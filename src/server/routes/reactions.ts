import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { reactionSchema } from "../../../shared/schemas";
import { reactions } from "../db/schema";
import type { Env } from "../env";
import { assertCheckinAccess } from "../lib/authz";
import { parseJson } from "../lib/http";
import { enforceRateLimit } from "../lib/ratelimit";
import type { AppDb } from "../types";

type Variables = { userId: string; db: AppDb };

export const reactionsRoute = new Hono<{ Bindings: Env; Variables: Variables }>()
  .get("/:checkinId", async (c) => {
    const db = c.get("db");
    const userId = c.get("userId");
    const checkinId = c.req.param("checkinId");
    await assertCheckinAccess(db, userId, checkinId);
    const rows = await db
      .select({ emoji: reactions.emoji, userId: reactions.userId })
      .from(reactions)
      .where(eq(reactions.checkinId, checkinId))
      .all();
    const summary: { emoji: string; count: number; mine: boolean }[] = [];
    for (const row of rows) {
      const entry = summary.find((item) => item.emoji === row.emoji);
      if (entry) {
        entry.count += 1;
        entry.mine ||= row.userId === userId;
      } else {
        summary.push({ emoji: row.emoji, count: 1, mine: row.userId === userId });
      }
    }
    return c.json({ reactions: summary });
  })
  .post("/:checkinId", async (c) => {
    const db = c.get("db");
    const userId = c.get("userId");
    const checkinId = c.req.param("checkinId");
    await enforceRateLimit(c.env.RATE_LIMITER, "reaction", userId);
    await assertCheckinAccess(db, userId, checkinId);
    const input = await parseJson(c.req.raw, reactionSchema);
    const id = crypto.randomUUID();
    await db.insert(reactions).values({ id, checkinId, userId, emoji: input.emoji }).onConflictDoNothing();
    return c.json({ ok: true }, 201);
  })
  .delete("/:checkinId/:emoji", async (c) => {
    const db = c.get("db");
    const userId = c.get("userId");
    const checkinId = c.req.param("checkinId");
    await assertCheckinAccess(db, userId, checkinId);
    await db.delete(reactions).where(and(
      eq(reactions.checkinId, checkinId),
      eq(reactions.userId, userId),
      eq(reactions.emoji, decodeURIComponent(c.req.param("emoji")))
    ));
    return c.json({ ok: true });
  });
