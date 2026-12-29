import { eq, lte } from "drizzle-orm";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { Database } from "../db";
import { sessions } from "../db/schema";

export const SESSION_COOKIE = "cl_session";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** 残り期間がこれを下回ったセッションは、利用時に期限を延ばす */
export const SESSION_RENEW_THRESHOLD_MS = 15 * 24 * 60 * 60 * 1000;

export function randomToken(byteLength = 32): string {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function isSecureRequest(c: Context): boolean {
  return new URL(c.req.url).protocol === "https:";
}

export function setSessionCookie(c: Context, token: string, expiresAt: Date) {
  setCookie(c, SESSION_COOKIE, token, {
    path: "/",
    httpOnly: true,
    secure: isSecureRequest(c),
    sameSite: "Lax",
    expires: expiresAt,
  });
}

export async function createSession(c: Context, db: Database, userId: string): Promise<void> {
  const token = randomToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  await db.batch([
    db.delete(sessions).where(lte(sessions.expiresAt, now)),
    db.insert(sessions).values({
      id: crypto.randomUUID(),
      tokenHash: await hashToken(token),
      userId,
      expiresAt,
    }),
  ]);
  setSessionCookie(c, token, expiresAt);
}

export async function destroySession(c: Context, db: Database): Promise<void> {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) await db.delete(sessions).where(eq(sessions.tokenHash, await hashToken(token)));
  deleteCookie(c, SESSION_COOKIE, { path: "/", secure: isSecureRequest(c) });
}
