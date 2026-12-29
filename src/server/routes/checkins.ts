import { Hono } from "hono";
import { z } from "zod";
import { checkinInputSchema, checkinUpdateSchema, emojiSchema, reactionInputSchema } from "../../shared/schemas";
import { createDb } from "../db";
import type { Env } from "../env";
import { decodeCursor } from "../lib/cursor";
import { badRequest, notFound, parseJson, parseWith } from "../lib/http";
import { enforceRateLimit } from "../lib/rate-limit";
import { addReaction, createCheckin, deleteCheckin, getCheckin, listCheckins, removeReaction, updateCheckin } from "../services/checkins";

const listQuery = z.object({
  cursor: z.string().max(400).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  userId: z.string().min(1).max(100).optional(),
});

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
  const checkin = await createCheckin(createDb(c.env.DB), {
    userId: user.id,
    input,
    movieCacheTtlSeconds: c.env.MOVIE_CACHE_TTL_SECONDS,
  });
  return c.json(checkin, 201);
});

checkinRoutes.get("/checkins/:id", async (c) => {
  const checkin = await getCheckin(createDb(c.env.DB), c.req.param("id"), c.get("user").id);
  if (!checkin) throw notFound("チェックインが見つかりません");
  return c.json(checkin);
});

checkinRoutes.patch("/checkins/:id", async (c) => {
  const userId = c.get("user").id;
  await enforceRateLimit(c.env.WRITE_RATE_LIMITER, `write:${userId}`);
  const input = await parseJson(c, checkinUpdateSchema);
  return c.json(await updateCheckin(createDb(c.env.DB), { userId, checkinId: c.req.param("id"), input }));
});

checkinRoutes.delete("/checkins/:id", async (c) => {
  const userId = c.get("user").id;
  await enforceRateLimit(c.env.WRITE_RATE_LIMITER, `write:${userId}`);
  await deleteCheckin(createDb(c.env.DB), { userId, checkinId: c.req.param("id") });
  return c.body(null, 204);
});

checkinRoutes.post("/checkins/:id/reactions", async (c) => {
  const userId = c.get("user").id;
  await enforceRateLimit(c.env.WRITE_RATE_LIMITER, `write:${userId}`);
  const { emoji } = await parseJson(c, reactionInputSchema);
  return c.json(await addReaction(createDb(c.env.DB), { userId, checkinId: c.req.param("id"), emoji }));
});

checkinRoutes.delete("/checkins/:id/reactions/:emoji", async (c) => {
  const userId = c.get("user").id;
  await enforceRateLimit(c.env.WRITE_RATE_LIMITER, `write:${userId}`);
  const emoji = parseWith(emojiSchema, c.req.param("emoji"));
  return c.json(await removeReaction(createDb(c.env.DB), { userId, checkinId: c.req.param("id"), emoji }));
});
