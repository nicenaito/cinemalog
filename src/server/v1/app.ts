import { OpenAPIHono } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";
import type { Env } from "../env";
import { ApiError, describeError } from "../lib/http";
import { requireAppToken } from "./middleware/require-app-token";
import { registerPublicAuthRoutes, registerSessionRoute } from "./routes/auth";
import { registerCheckinRoutes } from "./routes/checkins";
import { registerMeRoutes } from "./routes/me";
import { registerMovieRoutes } from "./routes/movies";
import { registerUserRoutes } from "./routes/users";

export const v1App = new OpenAPIHono<Env>({
  defaultHook: (result, c) => {
    if (!result.success) {
      return c.json({ error: result.error.issues[0]?.message ?? "入力内容が正しくありません", code: "invalid_request" }, 400);
    }
  },
});

v1App.onError((error, c) => {
  if (error instanceof HTTPException && error.status === 401) c.header("WWW-Authenticate", "Bearer");
  if (error instanceof ApiError) return c.json({ error: error.message, code: error.code }, error.status);
  if (error instanceof HTTPException) {
    // Hono の JSON パースと Content-Type 検証もリクエスト検証エラーにそろえる。
    if (error.status === 400 || error.status === 415) {
      return c.json({ error: "リクエストが正しくありません", code: "invalid_request" }, 400);
    }
    return c.json({ error: error.message || "リクエストが正しくありません", code: "http_error" }, error.status);
  }
  console.error(JSON.stringify({ event: "unhandled_error", method: c.req.method, path: c.req.path, error: describeError(error) }));
  return c.json({ error: "サーバーでエラーが発生しました", code: "internal_error" }, 500);
});

v1App.openAPIRegistry.registerComponent("securitySchemes", "bearerAuth", {
  type: "http",
  scheme: "bearer",
  description: "POST /api/v1/auth/register/verify または /login/verify で発行されるアプリ用アクセストークン",
});

v1App.openAPIRegistry.registerComponent("schemas", "WebAuthnCredentialType", {
  type: "string",
  enum: ["public-key"],
});

registerPublicAuthRoutes(v1App);
v1App.use("*", requireAppToken);
registerSessionRoute(v1App);
registerMeRoutes(v1App);
registerUserRoutes(v1App);
registerMovieRoutes(v1App);
registerCheckinRoutes(v1App);
v1App.all("*", (c) => c.json({ error: "見つかりませんでした", code: "not_found" }, 404));

export function getV1OpenApiDocument() {
  return v1App.getOpenAPIDocument({
    openapi: "3.0.3",
    info: { title: "Cinehako Mobile API", version: "1.0.0" },
    servers: [{ url: "/api/v1" }],
  });
}
