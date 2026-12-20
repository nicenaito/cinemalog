import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import type { ApiErrorBody } from "../shared/types";
import type { Env } from "./env";
import { ApiError } from "./lib/http";
import { requireUser } from "./middleware/require-user";
import { authRoutes } from "./routes/auth";
import { checkinRoutes } from "./routes/checkins";
import { meRoutes } from "./routes/me";
import { movieRoutes } from "./routes/movies";
import { userRoutes } from "./routes/users";

export const app = new Hono<Env>();

app.use(
  "/api/*",
  secureHeaders({
    xFrameOptions: "DENY",
    referrerPolicy: "strict-origin-when-cross-origin",
    contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
  }),
);
app.use("/api/*", csrf());
app.use("/api/*", async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store");
});

app.get("/api/health", (c) => c.json({ ok: true }));
app.route("/api", authRoutes);
app.use("/api/*", requireUser);
app.route("/api", meRoutes);
app.route("/api", userRoutes);
app.route("/api", movieRoutes);
app.route("/api", checkinRoutes);

app.notFound((c) => c.json<ApiErrorBody>({ error: "見つかりませんでした", code: "not_found" }, 404));

app.onError((error, c) => {
  if (error instanceof ApiError) {
    return c.json<ApiErrorBody>({ error: error.message, code: error.code }, error.status);
  }
  if (error instanceof HTTPException) {
    return c.json<ApiErrorBody>({ error: error.message || "リクエストが正しくありません", code: "http_error" }, error.status);
  }
  console.error(JSON.stringify({ event: "unhandled_error", method: c.req.method, path: c.req.path, error: String(error) }));
  return c.json<ApiErrorBody>({ error: "サーバーでエラーが発生しました", code: "internal_error" }, 500);
});

export default app;
