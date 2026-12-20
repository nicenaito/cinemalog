import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { checkinInputSchema, checkinUpdateSchema, emojiSchema, reactionInputSchema } from "../../shared/schemas";
import { createDb } from "../db";
import { checkins, reactions } from "../db/schema";
import type { Env } from "../env";
import { decodeCursor } from "../lib/cursor";
import { jstDateString } from "../lib/date";
import { badRequest, forbidden, notFound, parseJson, parseWith } from "../lib/http";
import { getOrFetchMovie } from "../lib/ogp";
import { enforceRateLimit } from "../lib/rate-limit";
import { getCheckin, listCheckins, summarizeReactions } from "../services/checkins";

const listQuery = z.object({
  cursor: z.string().max(400).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  userId: z.string().min(1).max(100).optional(),
});

/** 鑑賞日は 1900-01-01 から今日(JST)まで。 */
function assertWatchedOn(watchedOn: string) {
  if (watchedOn < "1900-01-01" || watchedOn > jstDateString(new Date())) {
    throw badRequest("鑑賞日は今日以前の日付を指定してください");
  }
}

export const checkinRoutes = new Hono<Env>();

checkinRoutes.get("/checkins", async (c) => {
  const query = parseWith(listQuery, c.req.query());
  const cursor = query.cursor ? decodeCursor(query.cursor) : null;
  if (query.cursor && !cursor) throw badRequest("cursor が正しくありません");
  const page = await listCheckins(createDb(c.env.DB), {
    viewerId: c.get("user").id,
    cursor,
    limit: query.limit,
    userId: query.userId,
  });
  return c.json(page);
});

checkinRoutes.post("/checkins", async (c) => {
  const user = c.get("user");
  await enforceRateLimit(c.env.WRITE_RATE_LIMITER, `write:${user.id}`);
  const input = await parseJson(c, checkinInputSchema);
  assertWatchedOn(input.watchedOn);

  const db = createDb(c.env.DB);
  const movie = await getOrFetchMovie(db, input.movieUrl, c.env.MOVIE_CACHE_TTL_SECONDS);
  const id = crypto.randomUUID();
  const now = new Date();
  await db.insert(checkins).values({
    id,
    userId: user.id,
    movieId: movie.id,
    theaterName: input.theaterName,
    rating: input.rating,
    review: input.review,
    watchedOn: input.watchedOn,
    createdAt: now,
    updatedAt: now,
  });
  console.log(JSON.stringify({ event: "checkin_created", checkinId: id, userId: user.id }));
  return c.json(await getCheckin(db, id, user.id), 201);
});

checkinRoutes.get("/checkins/:id", async (c) => {
  const checkin = await getCheckin(createDb(c.env.DB), c.req.param("id"), c.get("user").id);
  if (!checkin) throw notFound("チェックインが見つかりません");
  return c.json(checkin);
});

async function assertOwner(db: ReturnType<typeof createDb>, checkinId: string, userId: string) {
  const [row] = await db.select({ userId: checkins.userId }).from(checkins).where(eq(checkins.id, checkinId)).limit(1);
  if (!row) throw notFound("チェックインが見つかりません");
  if (row.userId !== userId) throw forbidden("自分のチェックインだけ変更できます");
}

checkinRoutes.patch("/checkins/:id", async (c) => {
  const user = c.get("user");
  await enforceRateLimit(c.env.WRITE_RATE_LIMITER, `write:${user.id}`);
  const input = await parseJson(c, checkinUpdateSchema);
  assertWatchedOn(input.watchedOn);
  const db = createDb(c.env.DB);
  const id = c.req.param("id");
  await assertOwner(db, id, user.id);
  await db
    .update(checkins)
    .set({ ...input, updatedAt: new Date() })
    .where(and(eq(checkins.id, id), eq(checkins.userId, user.id)));
  return c.json(await getCheckin(db, id, user.id));
});

checkinRoutes.delete("/checkins/:id", async (c) => {
  const user = c.get("user");
  const db = createDb(c.env.DB);
  const id = c.req.param("id");
  await assertOwner(db, id, user.id);
  await db.delete(checkins).where(and(eq(checkins.id, id), eq(checkins.userId, user.id)));
  return c.body(null, 204);
});

async function assertCheckinExists(db: ReturnType<typeof createDb>, checkinId: string) {
  const [row] = await db.select({ id: checkins.id }).from(checkins).where(eq(checkins.id, checkinId)).limit(1);
  if (!row) throw notFound("チェックインが見つかりません");
}

async function reactionResponse(db: ReturnType<typeof createDb>, checkinId: string, viewerId: string) {
  const map = await summarizeReactions(db, [checkinId], viewerId);
  return { reactions: map.get(checkinId) ?? [] };
}

checkinRoutes.post("/checkins/:id/reactions", async (c) => {
  const user = c.get("user");
  await enforceRateLimit(c.env.WRITE_RATE_LIMITER, `write:${user.id}`);
  const { emoji } = await parseJson(c, reactionInputSchema);
  const db = createDb(c.env.DB);
  const checkinId = c.req.param("id");
  await assertCheckinExists(db, checkinId);
  await db.insert(reactions).values({ id: crypto.randomUUID(), checkinId, userId: user.id, emoji }).onConflictDoNothing();
  return c.json(await reactionResponse(db, checkinId, user.id));
});

checkinRoutes.delete("/checkins/:id/reactions/:emoji", async (c) => {
  const user = c.get("user");
  const emoji = parseWith(emojiSchema, c.req.param("emoji"));
  const db = createDb(c.env.DB);
  const checkinId = c.req.param("id");
  await assertCheckinExists(db, checkinId);
  await db
    .delete(reactions)
    .where(and(eq(reactions.checkinId, checkinId), eq(reactions.userId, user.id), eq(reactions.emoji, emoji)));
  return c.json(await reactionResponse(db, checkinId, user.id));
});
