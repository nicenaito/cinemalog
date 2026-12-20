import { and, eq, gt } from "drizzle-orm";
import { getCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import { createDb } from "../db";
import { sessions, users } from "../db/schema";
import type { Env } from "../env";
import { ApiError } from "../lib/http";
import { SESSION_COOKIE, SESSION_RENEW_THRESHOLD_MS, SESSION_TTL_MS, hashToken, setSessionCookie } from "../lib/session";

export type AuthUser = { id: string; displayName: string; createdAt: Date };

/** 有効なセッションを要求する。セキュリティ境界は API 層のこのミドルウェア。 */
export const requireUser = createMiddleware<Env>(async (c, next) => {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) throw new ApiError(401, "ログインしてください", "unauthenticated");

  const db = createDb(c.env.DB);
  const tokenHash = await hashToken(token);
  const now = new Date();
  const [row] = await db
    .select({
      sessionId: sessions.id,
      expiresAt: sessions.expiresAt,
      id: users.id,
      displayName: users.displayName,
      createdAt: users.createdAt,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
    .limit(1);
  if (!row) throw new ApiError(401, "ログインしてください", "unauthenticated");

  if (row.expiresAt.getTime() - now.getTime() < SESSION_RENEW_THRESHOLD_MS) {
    const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
    await db.update(sessions).set({ expiresAt }).where(eq(sessions.id, row.sessionId));
    setSessionCookie(c, token, expiresAt);
  }

  c.set("user", { id: row.id, displayName: row.displayName, createdAt: row.createdAt });
  await next();
});
