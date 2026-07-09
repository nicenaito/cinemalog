import { and, desc, eq, inArray, lt, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { createCheckinSchema, timelineQuerySchema } from "../../../shared/schemas";
import { checkins, comments, movies, notificationOutbox, reactions, users } from "../db/schema";
import type { Env } from "../env";
import { assertGroupMember } from "../lib/authz";
import { parseJson, parseQuery } from "../lib/http";
import { getOrFetchMovie } from "../lib/ogp";
import { enforceRateLimit } from "../lib/ratelimit";
import type { AppDb } from "../types";

type Variables = { userId: string; db: AppDb };

export const checkinsRoute = new Hono<{ Bindings: Env; Variables: Variables }>()
  .get("/", async (c) => {
    const db = c.get("db");
    const userId = c.get("userId");
    const { groupId, cursor, limit } = parseQuery(
      { groupId: c.req.query("groupId"), cursor: c.req.query("cursor"), limit: c.req.query("limit") },
      timelineQuerySchema
    );
    await assertGroupMember(db, userId, groupId);

    // カーソルは "createdAtMs_id"。createdAt が同時刻の行を取りこぼさないよう id でタイブレーク
    const cursorCondition = (() => {
      if (!cursor) return undefined;
      const [ms, id] = cursor.split("_");
      const createdAt = new Date(Number(ms));
      return or(
        lt(checkins.createdAt, createdAt),
        and(eq(checkins.createdAt, createdAt), lt(checkins.id, id))
      );
    })();

    const rows = await db
      .select({
        id: checkins.id,
        theaterName: checkins.theaterName,
        rating: checkins.rating,
        reviewText: checkins.reviewText,
        watchedAt: checkins.watchedAt,
        createdAt: checkins.createdAt,
        userId: checkins.userId,
        userName: users.name,
        userImage: users.image,
        movie: {
          id: movies.id,
          title: movies.title,
          url: movies.url,
          imageUrl: movies.imageUrl,
          description: movies.description
        },
        commentCount: sql<number>`count(distinct ${comments.id})`
      })
      .from(checkins)
      .innerJoin(users, eq(users.id, checkins.userId))
      .innerJoin(movies, eq(movies.id, checkins.movieId))
      .leftJoin(comments, eq(comments.checkinId, checkins.id))
      .where(cursorCondition ? and(eq(checkins.groupId, groupId), cursorCondition) : eq(checkins.groupId, groupId))
      .groupBy(checkins.id)
      .orderBy(desc(checkins.createdAt), desc(checkins.id))
      .limit(limit + 1)
      .all();

    const hasNext = rows.length > limit;
    const page = hasNext ? rows.slice(0, limit) : rows;

    // リアクションはページ内チェックイン分を1クエリで取得し、絵文字別に集計する
    const reactionsByCheckin = new Map<string, { emoji: string; count: number; mine: boolean }[]>();
    if (page.length > 0) {
      const reactionRows = await db
        .select({ checkinId: reactions.checkinId, emoji: reactions.emoji, userId: reactions.userId })
        .from(reactions)
        .where(inArray(reactions.checkinId, page.map((row) => row.id)))
        .all();
      for (const row of reactionRows) {
        const list = reactionsByCheckin.get(row.checkinId) ?? [];
        const entry = list.find((item) => item.emoji === row.emoji);
        if (entry) {
          entry.count += 1;
          entry.mine ||= row.userId === userId;
        } else {
          list.push({ emoji: row.emoji, count: 1, mine: row.userId === userId });
        }
        reactionsByCheckin.set(row.checkinId, list);
      }
    }

    const items = page.map((row) => ({ ...row, reactions: reactionsByCheckin.get(row.id) ?? [] }));
    const last = items.at(-1);
    return c.json({
      items,
      nextCursor: hasNext && last ? `${last.createdAt.getTime()}_${last.id}` : null
    });
  })
  .post("/", async (c) => {
    const db = c.get("db");
    const userId = c.get("userId");
    await enforceRateLimit(c.env.RATE_LIMITER, "checkin", userId);
    const input = await parseJson(c.req.raw, createCheckinSchema);
    await assertGroupMember(db, userId, input.groupId);

    const movie = await getOrFetchMovie(db, input.movieUrl, Number(c.env.MOVIE_CACHE_TTL_SECONDS || 604800));
    const checkinId = crypto.randomUUID();
    const outboxId = crypto.randomUUID();

    // チェックイン本体と通知outboxを原子的に登録（片方だけ残る状態を防ぐ）
    await db.batch([
      db.insert(checkins).values({
        id: checkinId,
        userId,
        groupId: input.groupId,
        theaterName: input.theaterName,
        movieId: movie.id,
        rating: input.rating ?? null,
        reviewText: input.reviewText,
        watchedAt: input.watchedAt ? new Date(input.watchedAt) : null
      }),
      db.insert(notificationOutbox).values({ id: outboxId, checkinId, groupId: input.groupId })
    ]);

    // 通知はDB登録と分離: エンキュー失敗でもチェックインは成功扱い（outboxがpendingで残り追跡可能）
    try {
      await c.env.NOTIFICATION_QUEUE.send({ outboxId, checkinId, groupId: input.groupId });
    } catch (error) {
      console.error(JSON.stringify({ level: "error", event: "queue_send_failed", outboxId, error: error instanceof Error ? error.message : String(error) }));
    }

    return c.json({ id: checkinId }, 201);
  });
