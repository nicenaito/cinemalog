import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import { createDb } from "../../db";
import type { Env } from "../../env";
import { decodeCursor } from "../../lib/cursor";
import { badRequest, notFound } from "../../lib/http";
import { addReaction, createCheckin, deleteCheckin, getCheckin, listCheckins, removeReaction, updateCheckin } from "../../services/checkins";
import {
  bearerSecurity,
  checkinCreateInput,
  checkinEditInput,
  checkinListQuery,
  checkinPageSchema,
  checkinSchema,
  errorResponse,
  idParams,
  invalidRequest,
  jsonBody,
  jsonResponse,
  noContent,
  notFoundResponse,
  ogpFailed,
  rateLimited,
  reactionInput,
  reactionParams,
  reactionsSchema,
  unauthenticated,
  writeLimit,
} from "../schemas";

const forbidden = errorResponse("forbidden");

export function registerCheckinRoutes(app: OpenAPIHono<Env>) {
  app.openapi(createRoute({
    method: "get",
    path: "/checkins",
    operationId: "listCheckins",
    security: bearerSecurity,
    request: { query: checkinListQuery },
    responses: {
      200: jsonResponse("チェックイン一覧", checkinPageSchema),
      400: invalidRequest,
      401: unauthenticated,
    },
  }), async (c) => {
    const { cursor: encodedCursor, limit, userId } = c.req.valid("query");
    const cursor = encodedCursor ? decodeCursor(encodedCursor) : null;
    if (encodedCursor && !cursor) throw badRequest("cursor が正しくありません");
    const page = await listCheckins(createDb(c.env.DB), { viewerId: c.get("user").id, cursor, limit, userId });
    return c.json(page, 200);
  });

  app.openapi(createRoute({
    method: "post",
    path: "/checkins",
    operationId: "createCheckin",
    security: bearerSecurity,
    middleware: writeLimit,
    request: { body: jsonBody(checkinCreateInput) },
    responses: {
      201: jsonResponse("作成したチェックイン", checkinSchema),
      400: invalidRequest,
      401: unauthenticated,
      422: ogpFailed,
      429: rateLimited,
    },
  }), async (c) => {
    const checkin = await createCheckin(createDb(c.env.DB), {
      userId: c.get("user").id,
      input: c.req.valid("json"),
      movieCacheTtlSeconds: c.env.MOVIE_CACHE_TTL_SECONDS,
    });
    if (!checkin) throw new Error("作成したチェックインが見つかりません");
    return c.json(checkin, 201);
  });

  app.openapi(createRoute({
    method: "get",
    path: "/checkins/{id}",
    operationId: "getCheckin",
    security: bearerSecurity,
    request: { params: idParams },
    responses: { 200: jsonResponse("チェックイン詳細", checkinSchema), 401: unauthenticated, 404: notFoundResponse },
  }), async (c) => {
    const checkin = await getCheckin(createDb(c.env.DB), c.req.valid("param").id, c.get("user").id);
    if (!checkin) throw notFound("チェックインが見つかりません");
    return c.json(checkin, 200);
  });

  app.openapi(createRoute({
    method: "patch",
    path: "/checkins/{id}",
    operationId: "updateCheckin",
    security: bearerSecurity,
    middleware: writeLimit,
    request: { params: idParams, body: jsonBody(checkinEditInput) },
    responses: {
      200: jsonResponse("更新したチェックイン", checkinSchema),
      400: invalidRequest,
      401: unauthenticated,
      403: forbidden,
      404: notFoundResponse,
      429: rateLimited,
    },
  }), async (c) => {
    const checkin = await updateCheckin(createDb(c.env.DB), {
      userId: c.get("user").id,
      checkinId: c.req.valid("param").id,
      input: c.req.valid("json"),
    });
    if (!checkin) throw notFound("チェックインが見つかりません");
    return c.json(checkin, 200);
  });

  app.openapi(createRoute({
    method: "delete",
    path: "/checkins/{id}",
    operationId: "deleteCheckin",
    security: bearerSecurity,
    middleware: writeLimit,
    request: { params: idParams },
    responses: { 204: noContent, 401: unauthenticated, 403: forbidden, 404: notFoundResponse, 429: rateLimited },
  }), async (c) => {
    await deleteCheckin(createDb(c.env.DB), { userId: c.get("user").id, checkinId: c.req.valid("param").id });
    return c.body(null, 204);
  });

  app.openapi(createRoute({
    method: "post",
    path: "/checkins/{id}/reactions",
    operationId: "addReaction",
    security: bearerSecurity,
    middleware: writeLimit,
    request: { params: idParams, body: jsonBody(reactionInput) },
    responses: {
      200: jsonResponse("現在のリアクション集計", reactionsSchema),
      400: invalidRequest,
      401: unauthenticated,
      404: notFoundResponse,
      429: rateLimited,
    },
  }), async (c) => {
    const { emoji } = c.req.valid("json");
    const reactions = await addReaction(createDb(c.env.DB), { userId: c.get("user").id, checkinId: c.req.valid("param").id, emoji });
    return c.json(reactions, 200);
  });

  app.openapi(createRoute({
    method: "delete",
    path: "/checkins/{id}/reactions/{emoji}",
    operationId: "removeReaction",
    security: bearerSecurity,
    middleware: writeLimit,
    request: { params: reactionParams },
    responses: {
      200: jsonResponse("現在のリアクション集計", reactionsSchema),
      400: invalidRequest,
      401: unauthenticated,
      404: notFoundResponse,
      429: rateLimited,
    },
  }), async (c) => {
    const { id, emoji } = c.req.valid("param");
    return c.json(await removeReaction(createDb(c.env.DB), { userId: c.get("user").id, checkinId: id, emoji }), 200);
  });
}
