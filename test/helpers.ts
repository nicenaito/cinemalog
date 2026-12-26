import { createDb, type Database } from "../src/server/db";
import { appTokens, authChallenges, checkins, movies, passkeys, reactions, sessions, users } from "../src/server/db/schema";
import { SESSION_COOKIE, SESSION_TTL_MS, hashToken, randomToken } from "../src/server/lib/session";

import { APP_TOKEN_PREFIX, APP_TOKEN_TTL_MS } from "../src/server/services/auth";

export { createDb };

export async function clearDatabase(db: Database) {
  await db.delete(reactions);
  await db.delete(checkins);
  await db.delete(movies);
  await db.delete(sessions);
  await db.delete(appTokens);
  await db.delete(passkeys);
  await db.delete(authChallenges);
  await db.delete(users);
}

export async function createTestUser(db: Database, displayName = "テストユーザー") {
  const now = new Date();
  const [user] = await db.insert(users).values({ id: crypto.randomUUID(), displayName, createdAt: now, updatedAt: now }).returning();
  return user!;
}

/** ログイン済みのユーザーを作り、リクエストに付ける Cookie ヘッダーを返す。 */
export async function createSignedInUser(db: Database, displayName?: string, options: { expiresAt?: Date } = {}) {
  const user = await createTestUser(db, displayName);
  const token = randomToken();
  await db.insert(sessions).values({
    id: crypto.randomUUID(),
    tokenHash: await hashToken(token),
    userId: user.id,
    expiresAt: options.expiresAt ?? new Date(Date.now() + SESSION_TTL_MS),
  });
  return { user, cookie: `${SESSION_COOKIE}=${token}` };
}

export async function createTestAppToken(
  db: Database,
  userId: string,
  { expiresAt = new Date(Date.now() + APP_TOKEN_TTL_MS), lastUsedAt = null }: {
    expiresAt?: Date;
    lastUsedAt?: Date | null;
  } = {},
) {
  const token = APP_TOKEN_PREFIX + randomToken(32);
  const [row] = await db.insert(appTokens).values({
    id: crypto.randomUUID(),
    tokenHash: await hashToken(token),
    userId,
    expiresAt,
    lastUsedAt,
  }).returning();
  return { token, headers: { Authorization: `Bearer ${token}` }, row };
}

export async function createTestPasskey(db: Database, userId: string, id: string = crypto.randomUUID()) {
  const [row] = await db
    .insert(passkeys)
    .values({ id, userId, publicKey: "AA", counter: 0, deviceType: "multiDevice", backedUp: true, name: "Mac" })
    .returning();
  return row!;
}

export async function createTestMovie(db: Database, overrides: Partial<typeof movies.$inferInsert> = {}) {
  const id = overrides.id ?? crypto.randomUUID();
  const [row] = await db
    .insert(movies)
    .values({
      id,
      url: `https://eiga.com/movie/${id}/`,
      title: "テスト映画",
      imageUrl: "https://eiga.k-img.com/poster.jpg",
      description: "あらすじ",
      fetchedAt: new Date(),
      ...overrides,
    })
    .returning();
  return row!;
}

export async function createTestCheckin(
  db: Database,
  userId: string,
  movieId: string,
  overrides: Partial<typeof checkins.$inferInsert> = {},
) {
  const now = overrides.createdAt ?? new Date();
  const [row] = await db
    .insert(checkins)
    .values({
      id: crypto.randomUUID(),
      userId,
      movieId,
      theaterName: "テスト劇場",
      rating: 4,
      review: "よかった",
      watchedOn: "2026-12-01",
      createdAt: now,
      updatedAt: now,
      ...overrides,
    })
    .returning();
  return row!;
}

export function eigaHtml(meta: { title?: string; image?: string; description?: string }) {
  const tags = [
    meta.title && `<meta property="og:title" content="${meta.title}">`,
    meta.image && `<meta property="og:image" content="${meta.image}">`,
    meta.description && `<meta property="og:description" content="${meta.description}">`,
  ].filter(Boolean);
  return `<!doctype html><html><head>${tags.join("")}</head><body></body></html>`;
}

/** 既存のユーザーに別端末のセッションを追加する。 */
export async function createTestSession(db: Database, userId: string, expiresAt = new Date(Date.now() + SESSION_TTL_MS)) {
  const token = randomToken();
  const [row] = await db.insert(sessions).values({
    id: crypto.randomUUID(),
    tokenHash: await hashToken(token),
    userId,
    expiresAt,
  }).returning();
  return { row: row!, cookie: `${SESSION_COOKIE}=${token}` };
}
