import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearDatabase,
  createDb,
  createSignedInUser,
  createTestAppToken,
  createTestCheckin,
  createTestMovie,
  createTestPasskey,
  createTestSession,
} from "../../../test/helpers";
import { appTokens, authChallenges, checkins, movies, passkeys, reactions, sessions, users } from "../db/schema";
import app from "../index";
import { CHALLENGE_TTL_MS } from "../lib/webauthn";
import { addPasskey } from "../services/me";

const db = createDb(env.DB);
const origin = "http://localhost";
const webHeaders = { Origin: origin };
const emoji = "👍";

beforeEach(async () => {
  await clearDatabase(db);
});

async function createChallenge(userId: string) {
  const [row] = await db.insert(authChallenges).values({
    id: crypto.randomUUID(),
    kind: "registration",
    challenge: "test-challenge",
    userId,
    expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS),
  }).returning();
  return row!;
}

async function createReaction(checkinId: string, userId: string) {
  const [row] = await db.insert(reactions).values({
    id: crypto.randomUUID(),
    checkinId,
    userId,
    emoji,
  }).returning();
  return row!;
}

function readAccountTables() {
  return db.batch([
    db.select().from(users),
    db.select().from(passkeys),
    db.select().from(sessions),
    db.select().from(appTokens),
    db.select().from(checkins),
    db.select().from(reactions),
    db.select().from(authChallenges),
    db.select().from(movies),
  ]);
}

async function setupAccounts(expiresAt?: Date) {
  const { user, cookie } = await createSignedInUser(db, "退会する人", { expiresAt });
  const other = await createSignedInUser(db, "残る人");
  const secondSession = await createTestSession(db, user.id);
  const token = await createTestAppToken(db, user.id, { lastUsedAt: new Date() });
  const secondToken = await createTestAppToken(db, user.id);
  const otherToken = await createTestAppToken(db, other.user.id);
  const passkey = await createTestPasskey(db, user.id);
  await createTestPasskey(db, user.id);
  const otherPasskey = await createTestPasskey(db, other.user.id);
  const challenge = await createChallenge(user.id);
  const otherChallenge = await createChallenge(other.user.id);
  const checkin = await createTestCheckin(db, user.id, (await createTestMovie(db)).id);
  const otherCheckin = await createTestCheckin(db, other.user.id, (await createTestMovie(db)).id);
  await createReaction(otherCheckin.id, user.id);
  await createReaction(checkin.id, other.user.id);
  const otherReaction = await createReaction(otherCheckin.id, other.user.id);
  return {
    user, other, cookie, secondSession, token, secondToken, otherToken, passkey, otherPasskey,
    challenge, otherChallenge, checkin, otherCheckin, otherReaction,
  };
}

describe.each([
  { name: "Web", prefix: "/api" },
  { name: "v1", prefix: "/api/v1" },
])("$name の書き込み制限と退会", ({ prefix }) => {
  const isWeb = prefix === "/api";

  it.each([
    { method: "DELETE", path: "/checkins/:checkinId" },
    { method: "DELETE", path: "/checkins/:checkinId/reactions/:emoji" },
    { method: "PATCH", path: "/me", body: { displayName: "変更後" } },
    { method: "POST", path: "/me/passkeys/options" },
    { method: "POST", path: "/me/passkeys/verify", body: {
      response: {
        id: "abc", rawId: "abc", type: "public-key", clientExtensionResults: {},
        response: { clientDataJSON: "e30", attestationObject: "AA" },
      },
    } },
    { method: "PATCH", path: "/me/passkeys/:passkeyId", body: { name: "変更後の名前" } },
    { method: "DELETE", path: "/me/passkeys/:passkeyId" },
    { method: "DELETE", path: "/me" },
  ])("$method $path は制限超過時にデータを変更しない", async ({ method, path, body }) => {
    const { user, cookie, token, passkey, challenge, checkin, otherCheckin } = await setupAccounts();
    const before = await readAccountTables();
    const limit = vi.fn(async () => ({ success: false }));
    const limitedEnv = { ...env, WRITE_RATE_LIMITER: { limit } };
    const headers = isWeb ? { ...webHeaders, Cookie: `${cookie}; cl_challenge=${challenge.id}` } : token.headers;
    const checkinId = path.endsWith("/:emoji") ? otherCheckin.id : checkin.id;
    const url = prefix + path.replace(":checkinId", checkinId)
      .replace(":emoji", encodeURIComponent(emoji)).replace(":passkeyId", passkey.id);
    const json = path === "/me/passkeys/verify" && !isWeb ? { ...body, challengeId: challenge.id } : body;
    const response = await app.request(url, {
      method,
      headers: json ? { ...headers, "Content-Type": "application/json" } : headers,
      body: json ? JSON.stringify(json) : undefined,
    }, limitedEnv);

    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({ code: "rate_limited" });
    expect(limit).toHaveBeenCalledExactlyOnceWith({ key: `write:${user.id}` });
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(await readAccountTables()).toEqual(before);
  });

  it("パスキー追加の verify は JSON の解析より先に制限する", async () => {
    const { cookie, token } = await setupAccounts();
    const headers = isWeb ? { ...webHeaders, Cookie: cookie } : token.headers;
    const response = await app.request(prefix + "/me/passkeys/verify", {
      method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: "{",
    }, { ...env, WRITE_RATE_LIMITER: { limit: async () => ({ success: false }) } });
    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({ code: "rate_limited" });
  });

  it("書き込み制限に達していても GET とログアウトは使える", async () => {
    const { user, cookie } = await createSignedInUser(db);
    const token = await createTestAppToken(db, user.id);
    const headers = isWeb ? { ...webHeaders, Cookie: cookie } : token.headers;
    const limit = vi.fn(async () => ({ success: false }));
    const limitedEnv = { ...env, WRITE_RATE_LIMITER: { limit } };

    expect((await app.request(prefix + "/me", { headers }, limitedEnv)).status).toBe(200);
    expect((await app.request(prefix + "/me/passkeys", { headers }, limitedEnv)).status).toBe(200);
    expect((await app.request(prefix + "/auth/session", { method: "DELETE", headers }, limitedEnv)).status).toBe(204);
    expect(limit).not.toHaveBeenCalled();
  });

  it("未認証なら退会できない", async () => {
    const response = await app.request(prefix + "/me", { method: "DELETE", headers: webHeaders }, env);
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ code: "unauthenticated" });
    if (!isWeb) expect(response.headers.get("WWW-Authenticate")).toBe("Bearer");
  });

  it("退会した本人のデータと認証情報を削除し、他人のデータと映画を残す", async () => {
    const {
      other, cookie, secondSession, token, secondToken, otherToken, otherPasskey,
      challenge, otherChallenge, otherCheckin, otherReaction,
    } = await setupAccounts(new Date(Date.now() + 24 * 60 * 60 * 1000));
    const beforeMovies = await db.select().from(movies);
    const headers = isWeb ? { ...webHeaders, Cookie: `${cookie}; cl_challenge=${challenge.id}` } : token.headers;
    const deleted = await app.request(prefix + "/me", { method: "DELETE", headers }, env);
    expect(deleted.status).toBe(204);
    expect(await deleted.text()).toBe("");
    if (isWeb) {
      expect(deleted.headers.getSetCookie()).toEqual([
        expect.stringMatching(/^cl_session=; Max-Age=0; Path=\/(?:;|$)/),
        expect.stringMatching(/^cl_challenge=; Max-Age=0; Path=\/api(?:;|$)/),
      ]);
    } else {
      expect(deleted.headers.getSetCookie()).toEqual([]);
    }

    const [remainingUsers, remainingPasskeys, remainingSessions, remainingTokens, remainingCheckins,
      remainingReactions, remainingChallenges, remainingMovies] = await readAccountTables();
    expect(remainingUsers).toEqual([other.user]);
    expect(remainingPasskeys).toEqual([otherPasskey]);
    expect(remainingSessions.map((row) => row.userId)).toEqual([other.user.id]);
    expect(remainingTokens).toEqual([otherToken.row]);
    expect(remainingCheckins).toEqual([otherCheckin]);
    expect(remainingReactions).toEqual([otherReaction]);
    expect(remainingChallenges).toEqual([otherChallenge]);
    expect(remainingMovies).toEqual(beforeMovies);

    for (const oldCookie of [cookie, secondSession.cookie]) {
      expect((await app.request("/api/me", { headers: { Cookie: oldCookie } }, env)).status).toBe(401);
    }
    for (const appToken of [token, secondToken]) {
      expect((await app.request("/api/v1/me", { headers: appToken.headers }, env)).status).toBe(401);
    }
  });
});

it("Web の退会は別オリジンの本文なし DELETE を拒否する", async () => {
  const { cookie } = await createSignedInUser(db);
  const response = await app.request("/api/me", {
    method: "DELETE",
    headers: { Cookie: cookie, Origin: "https://other.example", "Sec-Fetch-Site": "cross-site" },
  }, env);
  expect(response.status).toBe(403);
  expect((await app.request("/api/me", { headers: { Cookie: cookie } }, env)).status).toBe(200);
});

it("存在しないユーザーにはパスキーを追加できない", async () => {
  await expect(addPasskey(db, {
    id: "orphan", userId: crypto.randomUUID(), publicKey: "AA", counter: 0,
    deviceType: "multiDevice", backedUp: true, transports: null,
  }, "削除済みのユーザー")).rejects.toMatchObject({
    cause: { message: expect.stringContaining("FOREIGN KEY constraint failed") },
  });
  expect(await db.select().from(passkeys)).toEqual([]);
});
