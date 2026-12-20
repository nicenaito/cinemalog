import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import { createDb } from "../../db";
import type { Env } from "../../env";
import { getOrFetchMovie } from "../../lib/ogp";
import {
  bearerSecurity,
  invalidRequest,
  jsonBody,
  jsonResponse,
  moviePreviewInput,
  movieSchema,
  ogpFailed,
  rateLimited,
  unauthenticated,
  writeLimit,
} from "../schemas";

export function registerMovieRoutes(app: OpenAPIHono<Env>) {
  app.openapi(createRoute({
    method: "post",
    path: "/movies/preview",
    operationId: "previewMovie",
    security: bearerSecurity,
    middleware: writeLimit,
    request: { body: jsonBody(moviePreviewInput) },
    responses: {
      200: jsonResponse("作品情報", movieSchema),
      400: invalidRequest,
      401: unauthenticated,
      422: ogpFailed,
      429: rateLimited,
    },
  }), async (c) => {
    const { url } = c.req.valid("json");
    const movie = await getOrFetchMovie(createDb(c.env.DB), url, c.env.MOVIE_CACHE_TTL_SECONDS);
    const { id, title, imageUrl, description } = movie;
    return c.json({ id, url: movie.url, title, imageUrl, description }, 200);
  });
}
