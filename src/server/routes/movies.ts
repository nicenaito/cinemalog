import { Hono } from "hono";
import { z } from "zod";
import { movieUrlSchema } from "../../../shared/schemas";
import type { Env } from "../env";
import { parseJson } from "../lib/http";
import { getOrFetchMovie } from "../lib/ogp";
import { enforceRateLimit } from "../lib/ratelimit";
import type { AppDb } from "../types";

type Variables = { userId: string; db: AppDb };

const previewSchema = z.object({ url: movieUrlSchema });

export const moviesRoute = new Hono<{ Bindings: Env; Variables: Variables }>().post("/preview", async (c) => {
  const db = c.get("db");
  // 外部サイトへのフェッチを伴うため、ユーザー単位でレート制限をかける
  await enforceRateLimit(c.env.RATE_LIMITER, "ogp", c.get("userId"));
  const input = await parseJson(c.req.raw, previewSchema);
  const movie = await getOrFetchMovie(db, input.url, Number(c.env.MOVIE_CACHE_TTL_SECONDS || 604800));
  return c.json({ movie });
});
