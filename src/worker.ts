import { eq } from "drizzle-orm";
import { createDb } from "./server/db/client";
import { notificationOutbox } from "./server/db/schema";
import type { Env, NotificationMessage } from "./server/env";
import { createApi } from "./server/index";
import { sendCheckinEmbed } from "./server/lib/discord";

const api = createApi();

// wrangler.toml の queues.consumers.max_retries と揃えること
const MAX_NOTIFICATION_ATTEMPTS = 4; // 初回 + リトライ3回

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) return api.fetch(request, env, ctx);
    return env.ASSETS.fetch(request);
  },

  async queue(batch: MessageBatch<NotificationMessage>, env: Env): Promise<void> {
    const db = createDb(env.DB);
    for (const message of batch.messages) {
      const { outboxId, checkinId } = message.body;
      const attempts = message.attempts;
      try {
        // 冪等性: 再配信で既に送信済みなら二重通知しない
        const outbox = await db
          .select({ status: notificationOutbox.status })
          .from(notificationOutbox)
          .where(eq(notificationOutbox.id, outboxId))
          .get();
        if (!outbox || outbox.status === "sent") {
          message.ack();
          continue;
        }

        await sendCheckinEmbed(db, env.APP_URL, checkinId);
        await db.update(notificationOutbox).set({
          status: "sent",
          attempts,
          sentAt: new Date(),
          lastError: null
        }).where(eq(notificationOutbox.id, outboxId));
        message.ack();
      } catch (error) {
        const isFinal = attempts >= MAX_NOTIFICATION_ATTEMPTS;
        try {
          // リトライが残っている間は pending のまま attempts / lastError だけ更新する
          await db.update(notificationOutbox).set({
            status: isFinal ? "failed" : "pending",
            attempts,
            lastError: (error instanceof Error ? error.message : String(error)).slice(0, 500)
          }).where(eq(notificationOutbox.id, outboxId));
        } catch (updateError) {
          console.error(JSON.stringify({
            level: "error",
            event: "outbox_update_failed",
            outboxId,
            error: updateError instanceof Error ? updateError.message : String(updateError)
          }));
        }
        // 最終試行の失敗は ack せず retry() に任せると DLQ へ移送される
        message.retry();
      }
    }
  }
};
