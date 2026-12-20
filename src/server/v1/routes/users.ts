import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import { count, eq } from "drizzle-orm";
import { createDb } from "../../db";
import { checkins } from "../../db/schema";
import type { Env } from "../../env";
import { notFound } from "../../lib/http";
import { findUser } from "../../services/auth";
import { toMe } from "../../services/me";
import { bearerSecurity, idParams, jsonResponse, notFoundResponse, unauthenticated, userProfileSchema } from "../schemas";

export function registerUserRoutes(app: OpenAPIHono<Env>) {
  app.openapi(createRoute({
    method: "get",
    path: "/users/{id}",
    operationId: "getUserProfile",
    security: bearerSecurity,
    request: { params: idParams },
    responses: { 200: jsonResponse("ユーザープロフィール", userProfileSchema), 401: unauthenticated, 404: notFoundResponse },
  }), async (c) => {
    const db = createDb(c.env.DB);
    const { id } = c.req.valid("param");
    const user = await findUser(db, id);
    if (!user) throw notFound("ユーザーが見つかりません");
    const [{ total }] = await db.select({ total: count() }).from(checkins).where(eq(checkins.userId, id));
    return c.json({ ...toMe(user), checkinCount: total }, 200);
  });
}
