import { and, eq, gt, isNull, lte, or } from "drizzle-orm";
import type { Database } from "../db";
import { appTokens, authChallenges, passkeys, sessions, users } from "../db/schema";
import type { AuthUser } from "../middleware/require-user";
import { hashToken, randomToken } from "../lib/session";
import type { finishRegistration } from "../lib/webauthn";

export type VerifiedPasskey = Awaited<ReturnType<typeof finishRegistration>>["passkey"];

export async function registerUser(
  db: Database,
  { userId, displayName, passkey, passkeyName }: {
    userId: string;
    displayName: string;
    passkey: VerifiedPasskey;
    passkeyName: string;
  },
): Promise<AuthUser> {
  const user = { id: userId, displayName, createdAt: new Date() };
  await db.batch([
    db.insert(users).values({ ...user, updatedAt: user.createdAt }),
    db.insert(passkeys).values({ ...passkey, name: passkeyName, lastUsedAt: user.createdAt }),
  ]);
  return user;
}

export async function findUser(db: Database, userId: string): Promise<AuthUser | undefined> {
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  return user;
}

export const APP_TOKEN_PREFIX = "cat_";
export const APP_TOKEN_TTL_MS = 90 * 24 * 60 * 60 * 1000;
export const APP_TOKEN_LAST_USED_INTERVAL_MS = 60 * 60 * 1000;

export async function issueAppToken(db: Database, userId: string, deviceName?: string) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + APP_TOKEN_TTL_MS);
  const token = APP_TOKEN_PREFIX + randomToken(32);
  await db.batch([
    db.delete(appTokens).where(lte(appTokens.expiresAt, now)),
    db.delete(authChallenges).where(lte(authChallenges.expiresAt, now)),
    db.insert(appTokens).values({
      id: crypto.randomUUID(),
      userId,
      tokenHash: await hashToken(token),
      deviceName: deviceName ?? null,
      createdAt: now,
      expiresAt,
    }),
  ]);
  return { token, expiresAt };
}

export async function authenticateAppToken(db: Database, token: string): Promise<AuthUser | null> {
  const tokenHash = await hashToken(token);
  const now = new Date();
  const [row] = await db
    .select({
      id: appTokens.id,
      lastUsedAt: appTokens.lastUsedAt,
      user: { id: users.id, displayName: users.displayName, createdAt: users.createdAt },
    })
    .from(appTokens)
    .innerJoin(users, eq(appTokens.userId, users.id))
    .where(and(eq(appTokens.tokenHash, tokenHash), gt(appTokens.expiresAt, now)))
    .limit(1);
  if (!row) return null;

  const cutoff = new Date(now.getTime() - APP_TOKEN_LAST_USED_INTERVAL_MS);
  if (!row.lastUsedAt || row.lastUsedAt <= cutoff) {
    await db.update(appTokens).set({ lastUsedAt: now }).where(
      and(eq(appTokens.id, row.id), or(isNull(appTokens.lastUsedAt), lte(appTokens.lastUsedAt, cutoff))),
    );
  }
  return row.user;
}

export async function revokeAppToken(db: Database, token: string) {
  await db.delete(appTokens).where(eq(appTokens.tokenHash, await hashToken(token)));
}

export async function revokeAllSessions(db: Database, userId: string): Promise<void> {
  await db.batch([
    db.delete(sessions).where(eq(sessions.userId, userId)),
    db.delete(appTokens).where(eq(appTokens.userId, userId)),
    db.delete(authChallenges).where(eq(authChallenges.userId, userId)),
  ]);
  console.log(JSON.stringify({ event: "all_sessions_revoked", userId }));
}
