import type { PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/server";
import { env } from "cloudflare:test";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearDatabase, createDb, createSignedInUser, createTestSession } from "../../../test/helpers";
import { createWebAuthnAuthenticator } from "../../../test/webauthn-authenticator";
import { authChallenges, sessions } from "../db/schema";
import app from "../index";
import { SESSION_RENEW_THRESHOLD_MS } from "../lib/session";

const db = createDb(env.DB);
const json = (body: unknown, headers: Record<string, string> = {}) => ({
  method: "POST",
  headers: { "Content-Type": "application/json", ...headers },
  body: JSON.stringify(body),
});
let ipCounter = 0;
/** 認証系のレート制限は IP 単位なので、テストごとに別 IP にする */
const freshIp = () => ({ "CF-Connecting-IP": `192.0.2.${++ipCounter % 250}` });

beforeEach(async () => {
  await clearDatabase(db);
});

describe("GET /api/auth/config", () => {
  it("招待コードが必要かどうかだけを返す", async () => {
    const off = await app.request("/api/auth/config", {}, env);
    expect(await off.json()).toEqual({ registrationCodeRequired: false });
    const on = await app.request("/api/auth/config", {}, { ...env, REGISTRATION_CODE: "popcorn" });
    expect(await on.json()).toEqual({ registrationCodeRequired: true });
  });

  it.each([undefined, "false", "TRUE", ""])("招待コードがなく開放指定が %s なら登録を受け付けない", async (REGISTRATION_OPEN) => {
    const closed = { ...env, REGISTRATION_OPEN };
    const config = await app.request("/api/auth/config", {}, closed);
    expect(await config.json()).toEqual({ registrationCodeRequired: true });
    const response = await app.request("/api/auth/register/options", json({ displayName: "映画好き" }, freshIp()), closed);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ code: "invalid_registration_code", error: "現在、新規登録を受け付けていません" });
    expect(await db.select().from(authChallenges)).toHaveLength(0);
  });
});

describe("POST /api/auth/register/options", () => {
  it("パスキー作成用のオプションとチャレンジ Cookie を返す", async () => {
    const response = await app.request("/api/auth/register/options", json({ displayName: "映画好き" }, freshIp()), env);
    expect(response.status).toBe(200);
    const body = await response.json<PublicKeyCredentialCreationOptionsJSON>();
    expect(body.rp.id).toBe("localhost");
    expect(body.user.name).toBe("映画好き");
    expect(body.authenticatorSelection?.userVerification).toBe("required");
    expect(response.headers.get("set-cookie")).toContain("cl_challenge=");
    const stored = await db.select().from(authChallenges);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ kind: "registration", displayName: "映画好き", challenge: body.challenge });
  });

  it("表示名が空なら 400", async () => {
    const response = await app.request("/api/auth/register/options", json({ displayName: "  " }, freshIp()), env);
    expect(response.status).toBe(400);
  });

  it("招待コードが設定されていれば一致しないと 403", async () => {
    const withCode = { ...env, REGISTRATION_CODE: "popcorn" };
    const wrong = await app.request("/api/auth/register/options", json({ displayName: "a", registrationCode: "nope" }, freshIp()), withCode);
    expect(wrong.status).toBe(403);
    expect(await wrong.json()).toMatchObject({ code: "invalid_registration_code" });
    const missing = await app.request("/api/auth/register/options", json({ displayName: "a" }, freshIp()), withCode);
    expect(missing.status).toBe(403);
    const ok = await app.request("/api/auth/register/options", json({ displayName: "a", registrationCode: "popcorn" }, freshIp()), withCode);
    expect(ok.status).toBe(200);
  });
});

describe("POST /api/auth/register/verify・login/verify", () => {
  const fakeResponse = {
    id: "abc",
    rawId: "abc",
    type: "public-key",
    response: { clientDataJSON: "e30", attestationObject: "AA", authenticatorData: "AA", signature: "AA" },
    clientExtensionResults: {},
  };

  it("チャレンジ Cookie が無ければ 400", async () => {
    const response = await app.request("/api/auth/register/verify", json({ response: fakeResponse }, freshIp()), env);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "challenge_expired" });
  });

  it("不正な登録レスポンスは 400 で、チャレンジは使い捨てになる", async () => {
    const options = await app.request("/api/auth/register/options", json({ displayName: "a" }, freshIp()), env);
    const cookie = options.headers.get("set-cookie")!.split(";")[0]!;
    const first = await app.request("/api/auth/register/verify", json({ response: fakeResponse }, { Cookie: cookie, ...freshIp() }), env);
    expect(first.status).toBe(400);
    expect(await first.json()).toMatchObject({ code: "registration_failed" });
    expect(await db.select().from(authChallenges)).toHaveLength(0);
    const second = await app.request("/api/auth/register/verify", json({ response: fakeResponse }, { Cookie: cookie, ...freshIp() }), env);
    expect(await second.json()).toMatchObject({ code: "challenge_expired" });
  });

  it("本人確認のない登録を拒否し、本人確認のないログインは記録して許可する", async () => {
    const authenticator = await createWebAuthnAuthenticator();
    const origin = "http://localhost";
    const cookie = (response: Response) => response.headers.getSetCookie()[0]!.split(";")[0]!;
    const register = async (verified: boolean) => {
      const start = await app.request("/api/auth/register/options", json({ displayName: "映画好き" }, freshIp()), env);
      expect(start.status).toBe(200);
      const options = await start.json<PublicKeyCredentialCreationOptionsJSON>();
      return app.request("/api/auth/register/verify", json({
        response: await authenticator.register(options, origin, verified),
      }, { Cookie: cookie(start), ...freshIp() }), env);
    };

    const rejected = await register(false);
    expect(rejected.status).toBe(400);
    expect(await rejected.json()).toMatchObject({ code: "registration_failed" });
    const registered = await register(true);
    expect(registered.status).toBe(201);
    const { id } = await registered.json<{ id: string }>();

    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      for (const verified of [true, false]) {
        const start = await app.request("/api/auth/login/options", json({}, freshIp()), env);
        expect(start.status).toBe(200);
        const options = await start.json<PublicKeyCredentialRequestOptionsJSON>();
        expect(options.userVerification).toBe("preferred");
        const loggedIn = await app.request("/api/auth/login/verify", json({
          response: await authenticator.authenticate(options, origin, verified),
        }, { Cookie: cookie(start), ...freshIp() }), env);
        expect(loggedIn.status).toBe(200);
        expect(await loggedIn.json()).toMatchObject({ id });
        expect(log).toHaveBeenCalledTimes(verified ? 0 : 1);
      }
      expect(log).toHaveBeenCalledWith(JSON.stringify({ event: "passkey_login_without_uv", userId: id }));
    } finally {
      log.mockRestore();
    }
  });

  it("登録されていないパスキーでのログインは 401", async () => {
    const options = await app.request("/api/auth/login/options", json({}, freshIp()), env);
    expect(options.status).toBe(200);
    const cookie = options.headers.get("set-cookie")!.split(";")[0]!;
    const response = await app.request("/api/auth/login/verify", json({ response: fakeResponse }, { Cookie: cookie, ...freshIp() }), env);
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ code: "unknown_passkey" });
  });

  it("形の崩れたレスポンスは 400", async () => {
    const response = await app.request("/api/auth/login/verify", json({ response: { id: "x" } }, freshIp()), env);
    expect(response.status).toBe(400);
  });
});

describe("セッション", () => {
  it("Cookie が無いと 401", async () => {
    const response = await app.request("/api/me", {}, env);
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ code: "unauthenticated" });
  });

  it("期限切れのセッションは 401", async () => {
    const { cookie } = await createSignedInUser(db, "a", { expiresAt: new Date(Date.now() - 1000) });
    const response = await app.request("/api/me", { headers: { Cookie: cookie } }, env);
    expect(response.status).toBe(401);
  });

  it("有効なセッションならユーザーを返す", async () => {
    const { user, cookie } = await createSignedInUser(db, "映画好き");
    const response = await app.request("/api/me", { headers: { Cookie: cookie } }, env);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ id: user.id, displayName: "映画好き" });
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("残り期間が短いセッションは延長される", async () => {
    const { user, cookie } = await createSignedInUser(db, "a", { expiresAt: new Date(Date.now() + SESSION_RENEW_THRESHOLD_MS - 1000) });
    const response = await app.request("/api/me", { headers: { Cookie: cookie } }, env);
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toContain("cl_session=");
    const [row] = await db.select().from(sessions).where(eq(sessions.userId, user.id));
    expect(row!.expiresAt.getTime()).toBeGreaterThan(Date.now() + SESSION_RENEW_THRESHOLD_MS);
  });

  it("ログアウトでセッションが消える", async () => {
    const { cookie } = await createSignedInUser(db);
    const response = await app.request("/api/auth/session", { method: "DELETE", headers: { Cookie: cookie, Origin: "http://localhost" } }, env);
    expect(response.status).toBe(204);
    expect(await db.select().from(sessions)).toHaveLength(0);
    expect((await app.request("/api/me", { headers: { Cookie: cookie } }, env)).status).toBe(401);
  });
});

it("Web ログイン時に全ユーザーの期限切れセッションを掃除する", async () => {
  const origin = "http://localhost";
  const authenticator = await createWebAuthnAuthenticator();
  const registration = await app.request("/api/auth/register/options", json({ displayName: "映画好き" }, freshIp()), env);
  expect(registration.status).toBe(200);
  const registrationCookie = registration.headers.getSetCookie()[0]!.split(";")[0]!;
  const registrationOptions = await registration.json<PublicKeyCredentialCreationOptionsJSON>();
  const registered = await app.request("/api/auth/register/verify", json({
    response: await authenticator.register(registrationOptions, origin),
  }, { Cookie: registrationCookie, ...freshIp() }), env);
  expect(registered.status).toBe(201);
  const { id: userId } = await registered.json<{ id: string }>();
  const [existingSession] = await db.select().from(sessions).where(eq(sessions.userId, userId));
  const other = await createSignedInUser(db, "別のユーザー");
  const [otherSession] = await db.select().from(sessions).where(eq(sessions.userId, other.user.id));
  const past = new Date(Date.now() - 1000);
  await createTestSession(db, userId, past);
  await createTestSession(db, other.user.id, past);

  const login = await app.request("/api/auth/login/options", json({}, freshIp()), env);
  expect(login.status).toBe(200);
  const loginCookie = login.headers.getSetCookie()[0]!.split(";")[0]!;
  const loginOptions = await login.json<PublicKeyCredentialRequestOptionsJSON>();
  const loggedIn = await app.request("/api/auth/login/verify", json({
    response: await authenticator.authenticate(loginOptions, origin),
  }, { Cookie: loginCookie, ...freshIp() }), env);
  expect(loggedIn.status).toBe(200);

  const newSessionCookie = loggedIn.headers.getSetCookie().find((cookie) => cookie.startsWith("cl_session="));
  expect(newSessionCookie).toBeDefined();
  const sessionRows = await db.select().from(sessions);
  expect(sessionRows).toHaveLength(3);
  expect(sessionRows).toEqual(expect.arrayContaining([existingSession, otherSession]));
  expect(sessionRows.every((row) => row.expiresAt.getTime() > Date.now())).toBe(true);
  const response = await app.request("/api/me", { headers: { Cookie: newSessionCookie!.split(";")[0]! } }, env);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ id: userId });
});
