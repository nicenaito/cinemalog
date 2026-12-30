import type { PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/server";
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
import { createWebAuthnAuthenticator } from "../../../test/webauthn-authenticator";
import { appTokens, authChallenges, checkins, passkeys, sessions, users } from "../db/schema";
import app from "../index";
import { SESSION_RENEW_THRESHOLD_MS } from "../lib/session";

const db = createDb(env.DB);
beforeEach(async () => {
  await clearDatabase(db);
});

describe("/api/me", () => {
  it("表示名を変更できる", async () => {
    const { cookie } = await createSignedInUser(db, "before");
    const response = await app.request(
      "/api/me",
      { method: "PATCH", headers: { Cookie: cookie, "Content-Type": "application/json" }, body: JSON.stringify({ displayName: " after " }) },
      env,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ displayName: "after" });
  });

  it("41 文字以上の表示名は 400", async () => {
    const { cookie } = await createSignedInUser(db);
    const response = await app.request(
      "/api/me",
      { method: "PATCH", headers: { Cookie: cookie, "Content-Type": "application/json" }, body: JSON.stringify({ displayName: "あ".repeat(41) }) },
      env,
    );
    expect(response.status).toBe(400);
  });
});

describe("DELETE /api/me/sessions", () => {
  const path = "/api/me/sessions";
  const origin = "http://localhost";

  function readRevocableRows() {
    return db.batch([db.select().from(sessions), db.select().from(appTokens), db.select().from(authChallenges)]);
  }

  async function addPasskeyOptions(cookie: string) {
    const response = await app.request("/api/me/passkeys/options", {
      method: "POST", headers: { Cookie: cookie, Origin: origin },
    }, env);
    expect(response.status).toBe(200);
    return {
      options: await response.json<PublicKeyCredentialCreationOptionsJSON>(),
      challengeCookie: response.headers.getSetCookie()[0]!.split(";")[0]!,
    };
  }

  it("本人の全セッションとトークンを失効させ、他人の認証情報と本人のデータを残す", async () => {
    const { user, cookie } = await createSignedInUser(db);
    const other = await createSignedInUser(db, "other");
    const secondSession = await createTestSession(db, user.id);
    const firstToken = await createTestAppToken(db, user.id);
    const secondToken = await createTestAppToken(db, user.id);
    const otherToken = await createTestAppToken(db, other.user.id);
    const passkey = await createTestPasskey(db, user.id);
    const checkin = await createTestCheckin(db, user.id, (await createTestMovie(db)).id);

    const response = await app.request(path, { method: "DELETE", headers: { Cookie: cookie, Origin: origin } }, env);
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");

    const [remainingSessions, remainingTokens] = await readRevocableRows();
    expect(remainingSessions.map((row) => row.userId)).toEqual([other.user.id]);
    expect(remainingTokens).toEqual([otherToken.row]);
    expect(await db.select().from(users)).toEqual(expect.arrayContaining([user, other.user]));
    expect(await db.select().from(passkeys)).toEqual([passkey]);
    expect(await db.select().from(checkins)).toEqual([checkin]);

    for (const oldCookie of [cookie, secondSession.cookie]) {
      expect((await app.request("/api/me", { headers: { Cookie: oldCookie } }, env)).status).toBe(401);
    }
    for (const token of [firstToken, secondToken]) {
      expect((await app.request("/api/v1/me", { headers: token.headers }, env)).status).toBe(401);
    }
    expect((await app.request("/api/me", { headers: { Cookie: other.cookie } }, env)).status).toBe(200);
    expect((await app.request("/api/v1/me", { headers: otherToken.headers }, env)).status).toBe(200);
  });

  it("残り 15 日未満のセッションでも延長 Cookie を残さず、両方の Cookie を失効させる", async () => {
    const { cookie } = await createSignedInUser(db, undefined, {
      expiresAt: new Date(Date.now() + SESSION_RENEW_THRESHOLD_MS - 1000),
    });
    const response = await app.request(path, {
      method: "DELETE", headers: { Cookie: `${cookie}; cl_challenge=pending`, Origin: origin },
    }, env);

    expect(response.status).toBe(204);
    expect(response.headers.getSetCookie()).toEqual([
      expect.stringMatching(/^cl_session=; Max-Age=0; Path=\/(?:;|$)/),
      expect.stringMatching(/^cl_challenge=; Max-Age=0; Path=\/api(?:;|$)/),
    ]);
    expect(await db.select().from(sessions)).toEqual([]);
  });

  it.each([401, 403])("拒否された操作 (%s) では認証情報やチャレンジを削除しない", async (status) => {
    const { user, cookie } = await createSignedInUser(db);
    await createTestAppToken(db, user.id);
    await addPasskeyOptions(cookie);
    const before = await readRevocableRows();
    const headers: Record<string, string> = status === 401
      ? { Origin: origin }
      : { Cookie: cookie, Origin: "https://other.example", "Sec-Fetch-Site": "cross-site" };

    const response = await app.request(path, { method: "DELETE", headers }, env);
    expect(response.status).toBe(status);
    expect(await readRevocableRows()).toEqual(before);
  });

  it("失効の制限は専用キーを使い、通常の書き込み枠とは独立している", async () => {
    const { user, cookie } = await createSignedInUser(db);
    await createTestAppToken(db, user.id);
    await addPasskeyOptions(cookie);
    const before = await readRevocableRows();
    const limit = vi.fn(async ({ key }: { key: string }) => ({ success: key === `revoke:${user.id}` }));
    const limitedEnv = { ...env, WRITE_RATE_LIMITER: { limit } };
    const headers = { Cookie: cookie, Origin: origin };

    limit.mockResolvedValueOnce({ success: false });
    const rateLimited = await app.request(path, { method: "DELETE", headers }, limitedEnv);
    expect(rateLimited.status).toBe(429);
    expect(await rateLimited.json()).toMatchObject({ code: "rate_limited" });
    expect(limit).toHaveBeenCalledExactlyOnceWith({ key: `revoke:${user.id}` });
    expect(await readRevocableRows()).toEqual(before);

    const update = await app.request("/api/me", {
      method: "PATCH",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ displayName: "変更後" }),
    }, limitedEnv);
    expect(update.status).toBe(429);
    expect(limit).toHaveBeenNthCalledWith(2, { key: `write:${user.id}` });
    expect((await app.request(path, { method: "DELETE", headers }, limitedEnv)).status).toBe(204);
    expect(limit).toHaveBeenNthCalledWith(3, { key: `revoke:${user.id}` });
  });

  it("本人のパスキー追加チャレンジを削除し、ログイン用と他人の追加用は残す", async () => {
    const { user, cookie } = await createSignedInUser(db);
    const other = await createSignedInUser(db, "other");
    const authenticator = await createWebAuthnAuthenticator();
    const enrollment = await addPasskeyOptions(cookie);
    const added = await app.request("/api/me/passkeys/verify", {
      method: "POST",
      headers: { Cookie: `${cookie}; ${enrollment.challengeCookie}`, "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({ response: await authenticator.register(enrollment.options, origin) }),
    }, env);
    expect(added.status).toBe(201);

    const ownPending = await addPasskeyOptions(cookie);
    const otherPending = await addPasskeyOptions(other.cookie);
    const authHeaders = { "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.240", Origin: origin };
    const login = await app.request("/api/auth/login/options", { method: "POST", headers: authHeaders, body: "{}" }, env);
    expect(login.status).toBe(200);
    const loginOptions = await login.json<PublicKeyCredentialRequestOptionsJSON>();
    const loginCookie = login.headers.getSetCookie()[0]!.split(";")[0]!;
    expect(await db.select().from(authChallenges)).toHaveLength(3);

    const response = await app.request(path, {
      method: "DELETE", headers: { Cookie: `${cookie}; ${ownPending.challengeCookie}`, Origin: origin },
    }, env);
    expect(response.status).toBe(204);
    expect((await db.select().from(authChallenges)).map(({ id }) => `cl_challenge=${id}`).sort()).toEqual([
      loginCookie, otherPending.challengeCookie,
    ].sort());

    const relogin = await app.request("/api/auth/login/verify", {
      method: "POST",
      headers: { ...authHeaders, Cookie: loginCookie },
      body: JSON.stringify({ response: await authenticator.authenticate(loginOptions, origin) }),
    }, env);
    expect(relogin.status).toBe(200);
    expect(await relogin.json()).toMatchObject({ id: user.id });
    const newCookie = relogin.headers.getSetCookie().find((value) => value.startsWith("cl_session="))!.split(";")[0]!;
    expect((await app.request("/api/me", { headers: { Cookie: newCookie } }, env)).status).toBe(200);
    expect((await app.request("/api/me", { headers: { Cookie: cookie } }, env)).status).toBe(401);
  });
});

describe("/api/me/passkeys", () => {
  it("自分のパスキーだけを一覧する", async () => {
    const { user, cookie } = await createSignedInUser(db);
    const other = await createSignedInUser(db, "other");
    await createTestPasskey(db, user.id, "mine");
    await createTestPasskey(db, other.user.id, "theirs");
    const response = await app.request("/api/me/passkeys", { headers: { Cookie: cookie } }, env);
    const body = await response.json<{ items: { id: string }[] }>();
    expect(body.items.map((item) => item.id)).toEqual(["mine"]);
    expect(body.items[0]).not.toHaveProperty("publicKey");
  });

  it("最後の 1 つは削除できない", async () => {
    const { user, cookie } = await createSignedInUser(db);
    await createTestPasskey(db, user.id, "only");
    const response = await app.request("/api/me/passkeys/only", { method: "DELETE", headers: { Cookie: cookie, Origin: "http://localhost" } }, env);
    expect(response.status).toBe(409);
    expect(await db.select().from(passkeys)).toHaveLength(1);
  });

  it("2 つ以上あれば削除できる", async () => {
    const { user, cookie } = await createSignedInUser(db);
    await createTestPasskey(db, user.id, "a");
    await createTestPasskey(db, user.id, "b");
    const response = await app.request("/api/me/passkeys/a", { method: "DELETE", headers: { Cookie: cookie, Origin: "http://localhost" } }, env);
    expect(response.status).toBe(204);
    expect((await db.select().from(passkeys)).map((row) => row.id)).toEqual(["b"]);
  });

  it("他人のパスキーは削除・改名できない", async () => {
    const { cookie } = await createSignedInUser(db);
    const other = await createSignedInUser(db, "other");
    await createTestPasskey(db, other.user.id, "x");
    await createTestPasskey(db, other.user.id, "y");
    const del = await app.request("/api/me/passkeys/x", { method: "DELETE", headers: { Cookie: cookie, Origin: "http://localhost" } }, env);
    expect(del.status).toBe(404);
    const rename = await app.request(
      "/api/me/passkeys/x",
      { method: "PATCH", headers: { Cookie: cookie, "Content-Type": "application/json" }, body: JSON.stringify({ name: "hack" }) },
      env,
    );
    expect(rename.status).toBe(404);
    expect(await db.select().from(passkeys)).toHaveLength(2);
  });
});
