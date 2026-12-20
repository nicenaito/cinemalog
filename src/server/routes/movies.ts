import { Hono } from "hono";
import { z } from "zod";
import { movieUrlSchema } from "../../shared/schemas";
import type { Movie } from "../../shared/types";
import { createDb } from "../db";
import type { Env } from "../env";
import { parseJson } from "../lib/http";
import { getOrFetchMovie } from "../lib/ogp";
import { enforceRateLimit } from "../lib/rate-limit";

const previewInput = z.object({ url: movieUrlSchema });

export const movieRoutes = new Hono<Env>();

/** 映画.com の URL から作品情報を取得する(投稿前のプレビュー用)。結果はキャッシュされる。 */
movieRoutes.post("/movies/preview", async (c) => {
  await enforceRateLimit(c.env.WRITE_RATE_LIMITER, `write:${c.get("user").id}`);
  const { url } = await parseJson(c, previewInput);
  const row = await getOrFetchMovie(createDb(c.env.DB), url, c.env.MOVIE_CACHE_TTL_SECONDS);
  const movie: Movie = { id: row.id, url: row.url, title: row.title, imageUrl: row.imageUrl, description: row.description };
  return c.json(movie);
});
