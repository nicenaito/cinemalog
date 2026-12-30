import type { MiddlewareHandler } from "hono";
import type { ApiErrorBody } from "../../shared/types";
import type { Env } from "../env";

export const enforceHttps: MiddlewareHandler<Env> = async (c, next) => {
  const url = new URL(c.req.url);
  const host = url.hostname;
  const isLocal = host === "localhost" || host.endsWith(".localhost") || host === "127.0.0.1" || host === "[::1]";
  if (url.protocol !== "http:" || isLocal) return next();

  const isApi = c.req.path === "/api" || c.req.path.startsWith("/api/");
  if (!isApi && (c.req.method === "GET" || c.req.method === "HEAD")) {
    url.protocol = "https:";
    return c.redirect(url.href, 301);
  }

  return c.json<ApiErrorBody>({ error: "HTTPS で接続してください", code: "https_required" }, 403, {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
};
