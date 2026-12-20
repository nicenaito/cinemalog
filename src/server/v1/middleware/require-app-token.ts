import type { MiddlewareHandler } from "hono";
import { createDb } from "../../db";
import type { Env } from "../../env";
import { ApiError } from "../../lib/http";
import { authenticateAppToken } from "../../services/auth";

export const requireAppToken: MiddlewareHandler<Env> = async (c, next) => {
  const token = c.req.header("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  const user = token ? await authenticateAppToken(createDb(c.env.DB), token) : null;
  if (!token || !user) {
    c.header("WWW-Authenticate", "Bearer");
    throw new ApiError(401, "ログインしてください", "unauthenticated");
  }
  c.set("appToken", token);
  c.set("user", user);
  await next();
};
