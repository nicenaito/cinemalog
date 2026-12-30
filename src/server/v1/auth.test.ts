import type { PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/server";
import { env } from "cloudflare:test";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { clearDatabase, createDb, createSignedInUser, createTestAppToken, createTestUser } from "../../../test/helpers";
import { createWebAuthnAuthenticator } from "../../../test/webauthn-authenticator";
import { appTokens, authChallenges, passkeys, sessions } from "../db/schema";
import type { Bindings } from "../env";
import app from "../index";
import { hashToken } from "../lib/session";

const db = createDb(env.DB);
const v1 = "/api/v1";
const rpId = "cinehako.example";
const webOrigin = `https://${rpId}`;
const preview = "https://preview.example";
const androidOrigin = "android:apk-key-hash:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const fixedRp = { ...env, WEBAUTHN_RP_ID: rpId, ANDROID_CERT_SHA256: "00".repeat(32) };
const fakeResponse = { id: "abc", rawId: "abc", type: "public-key", response: { clientDataJSON: "e30" } };
let ip = 0;
const freshIp = () => ({ "CF-Connecting-IP": `198.51.100.${++ip}` });

function post(path: string, body?: unknown, bindings: Bindings = env, headers: Record<string, string> = freshIp()) {
  return app.request(path, {
    method: "POST",
    headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  }, bindings);
}

async function expectError(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual({ error: expect.any(String), code });
  if (status === 401) expect(response.headers.get("www-authenticate")).toBe("Bearer");
}

async function registerOptions(bindings: Bindings = env, base = v1) {
  const response = await post(`${base}/auth/register/options`, { displayName: "映画好き" }, bindings);
  expect(response.status).toBe(200);
  expect(response.headers.get("set-cookie")).toBeNull();
  return response.json<{ challengeId: string; options: PublicKeyCredentialCreationOptionsJSON }>();
}

async function loginOptions(bindings: Bindings = env, base = v1) {
  const response = await post(`${base}/auth/login/options`, undefined, bindings);
  expect(response.status).toBe(200);
  expect(response.headers.get("set-cookie")).toBeNull();
  return response.json<{ challengeId: string; options: PublicKeyCredentialRequestOptionsJSON }>();
}

const cookie = (response: Response) => response.headers.get("set-cookie")!.split(";")[0]!;

beforeEach(async () => {
  await clearDatabase(db);
});

describe("v1 認証リクエスト", () => {
  it("招待コードの要否だけを返し、設定時は一致した登録だけを許可する", async () => {
    const bindings = { ...env, REGISTRATION_CODE: "popcorn" };
    expect(await (await app.request(v1 + "/auth/config", {}, env)).json()).toEqual({ registrationCodeRequired: false });
    expect(await (await app.request(v1 + "/auth/config", {}, bindings)).json()).toEqual({ registrationCodeRequired: true });
    for (const registrationCode of [undefined, "wrong"]) {
      await expectError(await post(v1 + "/auth/register/options", { displayName: "A", registrationCode }, bindings), 403, "invalid_registration_code");
    }
    expect((await post(v1 + "/auth/register/options", { displayName: "A", registrationCode: "popcorn" }, bindings)).status).toBe(200);
  });

  it.each([undefined, "false", "TRUE", ""])("招待コードがなく開放指定が %s なら登録を受け付けない", async (REGISTRATION_OPEN) => {
    const closed = { ...env, REGISTRATION_OPEN };
    const config = await app.request(v1 + "/auth/config", {}, closed);
    expect(await config.json()).toEqual({ registrationCodeRequired: true });
    const response = await post(v1 + "/auth/register/options", { displayName: "A" }, closed);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ code: "invalid_registration_code", error: "現在、新規登録を受け付けていません" });
    expect(await db.select().from(authChallenges)).toHaveLength(0);
  });

  it("登録・ログインオプションが DB のチャレンジ ID を返す", async () => {
    const registration = await registerOptions();
    const login = await loginOptions();
    expect(registration.options.rp.id).toBe("localhost");
    expect(registration.options.authenticatorSelection?.userVerification).toBe("required");
    expect(login.options.rpId).toBe("localhost");
    expect(await db.select().from(authChallenges)).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: registration.challengeId, challenge: registration.options.challenge, kind: "registration" }),
      expect.objectContaining({ id: login.challengeId, challenge: login.options.challenge, kind: "authentication" }),
    ]));
  });

  it("ログインオプションは任意のボディを読まず、検証ルートの不正な JSON は 400 を返す", async () => {
    const init = { method: "POST", headers: { "Content-Type": "application/json", ...freshIp() }, body: "{" };
    expect((await app.request(v1 + "/auth/login/options", init, env)).status).toBe(200);
    await expectError(await app.request(v1 + "/auth/login/verify", init, env), 400, "invalid_request");
  });

  it.each(["register", "login"])("%s の challengeId 欠落は invalid_request", async (step) => {
    await expectError(await post(`${v1}/auth/${step}/verify`, { response: fakeResponse }), 400, "invalid_request");
  });

  it("不存在、期限切れ、再利用または kind 不一致のチャレンジを拒否する", async () => {
    const verify = (challengeId: string) => post(v1 + "/auth/register/verify", { challengeId, response: fakeResponse });
    await expectError(await verify(crypto.randomUUID()), 400, "challenge_expired");
    const expired = await registerOptions();
    await db.update(authChallenges).set({ expiresAt: new Date(0) }).where(eq(authChallenges.id, expired.challengeId));
    await expectError(await verify(expired.challengeId), 400, "challenge_expired");
    const active = await registerOptions();
    await expectError(await verify(active.challengeId), 400, "registration_failed");
    await expectError(await verify(active.challengeId), 400, "challenge_expired");
    const login = await loginOptions();
    await expectError(await verify(login.challengeId), 400, "challenge_expired");
    await expectError(await post(v1 + "/auth/login/verify", {
      challengeId: login.challengeId, response: fakeResponse,
    }), 401, "unknown_passkey");
  });

  it("認証レート制限を Web と別のキーにする", async () => {
    const headers = freshIp();
    for (let index = 0; index < 10; index++) {
      expect((await post(v1 + "/auth/login/options", {}, env, headers)).status).toBe(200);
    }
    await expectError(await post(v1 + "/auth/login/options", {}, env, headers), 429, "rate_limited");
    expect((await post("/api/auth/login/options", {}, env, headers)).status).toBe(200);
  });
});

describe("WebAuthn の登録とログイン", () => {
  it.each([["iOS / Web", webOrigin], ["Android", androidOrigin]])(
    "%s のオリジンを許可し、設定した RP ID を Preview URL でも使用する",
    async (_platform, origin) => {
      const base = preview + v1;
      const authenticator = await createWebAuthnAuthenticator();
      const { challengeId, options } = await registerOptions(fixedRp, base);
      expect(options.rp.id).toBe(rpId);
      const { clientExtensionResults: _extensions, ...response } = await authenticator.register(options, origin);
      const register = await post(base + "/auth/register/verify", { challengeId, response, deviceName: "  テスト端末  " }, fixedRp);
      expect(register.status).toBe(201);
      expect(register.headers.get("set-cookie")).toBeNull();
      const registered = await register.json<{ accessToken: string; tokenType: string; expiresAt: string; user: { id: string } }>();
      expect(registered).toMatchObject({
        accessToken: expect.stringMatching(/^cat_[A-Za-z0-9_-]{43}$/),
        tokenType: "Bearer",
        user: { displayName: "映画好き" },
      });
      const [row] = await db.select().from(appTokens);
      expect(row).toMatchObject({
        tokenHash: await hashToken(registered.accessToken),
        userId: registered.user.id,
        deviceName: "テスト端末",
        lastUsedAt: null,
      });
      expect(row!.tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(JSON.stringify(row)).not.toContain(registered.accessToken);
      expect(row!.expiresAt.getTime() - row!.createdAt.getTime()).toBe(90 * 24 * 60 * 60 * 1000);
      expect(registered.expiresAt).toBe(row!.expiresAt.toISOString());
      expect(await db.select().from(sessions)).toHaveLength(0);

      const login = await loginOptions(fixedRp, base);
      expect(login.options.rpId).toBe(rpId);
      const expired = await createTestAppToken(db, registered.user.id, { expiresAt: new Date(0) });
      const expiredChallenge = crypto.randomUUID();
      await db.insert(authChallenges).values({
        id: expiredChallenge, challenge: "expired", kind: "authentication", expiresAt: new Date(0),
      });
      const assertion = await authenticator.authenticate(login.options, origin);
      const loggedIn = await post(base + "/auth/login/verify", { challengeId: login.challengeId, response: assertion }, fixedRp);
      expect(loggedIn.status).toBe(200);
      expect(loggedIn.headers.get("set-cookie")).toBeNull();
      expect(await loggedIn.json()).toMatchObject({ user: registered.user, accessToken: expect.stringMatching(/^cat_/) });
      expect(await db.select().from(appTokens).where(eq(appTokens.id, expired.row!.id))).toHaveLength(0);
      expect(await db.select().from(authChallenges).where(eq(authChallenges.id, expiredChallenge))).toHaveLength(0);
      expect(await db.select().from(passkeys)).toEqual([
        expect.objectContaining({ id: authenticator.id, name: "テスト端末", counter: 1, lastUsedAt: expect.any(Date) }),
      ]);
    },
  );

  it("許可リスト外のオリジンを登録・ログインの両方で拒否する", async () => {
    const authenticator = await createWebAuthnAuthenticator();
    const registration = await registerOptions(fixedRp);
    await expectError(await post(v1 + "/auth/register/verify", {
      challengeId: registration.challengeId,
      response: await authenticator.register(registration.options, preview),
    }, fixedRp), 400, "registration_failed");
    const validRegistration = await registerOptions(fixedRp);
    expect((await post(v1 + "/auth/register/verify", {
      challengeId: validRegistration.challengeId,
      response: await authenticator.register(validRegistration.options, webOrigin),
    }, fixedRp)).status).toBe(201);
    const login = await loginOptions(fixedRp);
    await expectError(await post(v1 + "/auth/login/verify", {
      challengeId: login.challengeId,
      response: await authenticator.authenticate(login.options, preview),
    }, fixedRp), 401, "authentication_failed");
  });

  it.each(["Web", "v1"])("%s で作成したパスキーで他方にもログインできる", async (source) => {
    const authenticator = await createWebAuthnAuthenticator();
    const web = webOrigin + "/api";
    const mobile = preview + v1;
    if (source === "Web") {
      const start = await post(web + "/auth/register/options", { displayName: "Web" }, fixedRp);
      const options = await start.json<PublicKeyCredentialCreationOptionsJSON>();
      const registered = await post(web + "/auth/register/verify", {
        response: await authenticator.register(options, webOrigin),
      }, fixedRp, { ...freshIp(), Cookie: cookie(start) });
      expect(registered.status).toBe(201);

      const login = await loginOptions(fixedRp, mobile);
      const result = await post(mobile + "/auth/login/verify", {
        challengeId: login.challengeId,
        response: await authenticator.authenticate(login.options, webOrigin),
      }, fixedRp);
      expect(result.status).toBe(200);
      expect(await result.json()).toMatchObject({ user: await registered.json() });
    } else {
      const { challengeId, options } = await registerOptions(fixedRp, mobile);
      const registered = await post(mobile + "/auth/register/verify", {
        challengeId, response: await authenticator.register(options, webOrigin),
      }, fixedRp);
      expect(registered.status).toBe(201);

      const start = await post(web + "/auth/login/options", {}, fixedRp);
      const login = await start.json<PublicKeyCredentialRequestOptionsJSON>();
      const result = await post(web + "/auth/login/verify", {
        response: await authenticator.authenticate(login, webOrigin),
      }, fixedRp, { ...freshIp(), Cookie: cookie(start) });
      expect(result.status).toBe(200);
      expect(result.headers.getSetCookie()).toContainEqual(expect.stringMatching(/^cl_session=/));
      expect(await registered.json()).toMatchObject({ user: await result.json() });
    }
  });
});

describe("Web API の RP ID とオリジン", () => {
  const web = preview + "/api";
  const hostname = new URL(preview).hostname;

  async function webOptions<T>(path: string, body: unknown, sessionCookie?: string) {
    const start = await post(web + path + "/options", body, fixedRp, {
      ...freshIp(),
      ...(sessionCookie ? { Cookie: sessionCookie } : {}),
    });
    expect(start.status).toBe(200);
    const options = await start.json<T>();
    const headers = { ...freshIp(), Cookie: sessionCookie ? `${sessionCookie}; ${cookie(start)}` : cookie(start) };
    return { options, headers };
  }

  it("Web の新規登録とログインはリクエストのホスト名を使い、Android のオリジンを拒否する", async () => {
    const authenticator = await createWebAuthnAuthenticator();
    const register = async (origin: string) => {
      const path = "/auth/register";
      const { options, headers } = await webOptions<PublicKeyCredentialCreationOptionsJSON>(path, { displayName: "Web" });
      expect(options.rp.id).toBe(hostname);
      return post(web + path + "/verify", { response: await authenticator.register(options, origin) }, fixedRp, headers);
    };

    await expectError(await register(androidOrigin), 400, "registration_failed");
    expect((await register(preview)).status).toBe(201);

    const login = async (origin: string) => {
      const path = "/auth/login";
      const { options, headers } = await webOptions<PublicKeyCredentialRequestOptionsJSON>(path, {});
      expect(options.rpId).toBe(hostname);
      return post(web + path + "/verify", { response: await authenticator.authenticate(options, origin) }, fixedRp, headers);
    };

    const rejected = await login(androidOrigin);
    expect(rejected.status).toBe(401);
    expect(await rejected.json()).toMatchObject({ code: "authentication_failed" });
    expect((await login(preview)).status).toBe(200);
  });

  it("Web のパスキー追加はリクエストのホスト名を使い、Android のオリジンを拒否する", async () => {
    const { cookie: sessionCookie } = await createSignedInUser(db);
    const authenticator = await createWebAuthnAuthenticator();
    const addPasskey = async (origin: string, userVerified = true) => {
      const path = "/me/passkeys";
      const { options, headers } = await webOptions<PublicKeyCredentialCreationOptionsJSON>(path, {}, sessionCookie);
      expect(options.rp.id).toBe(hostname);
      expect(options.authenticatorSelection?.userVerification).toBe("required");
      return post(web + path + "/verify", { response: await authenticator.register(options, origin, userVerified) }, fixedRp, headers);
    };

    await expectError(await addPasskey(androidOrigin), 400, "registration_failed");
    await expectError(await addPasskey(preview, false), 400, "registration_failed");
    expect((await addPasskey(preview)).status).toBe(201);
  });
});

describe("Bearer 認証境界", () => {
  it("有効トークンのみログアウトでき、無効・期限切れ・失効済みは 401 を返す", async () => {
    const user = await createTestUser(db);
    const active = await createTestAppToken(db, user.id);
    const expired = await createTestAppToken(db, user.id, { expiresAt: new Date(0) });
    const logout = (headers: HeadersInit) => app.request(v1 + "/auth/session", { method: "DELETE", headers }, env);
    const revoked = await logout(active.headers);
    expect(revoked.status).toBe(204);
    expect(await revoked.text()).toBe("");
    for (const headers of [active.headers, expired.headers, { Authorization: "Bearer invalid" }, { Authorization: "Basic abc" }, {}]) {
      await expectError(await logout(headers), 401, "unauthenticated");
      await expectError(await app.request(v1 + "/me", { headers }, env), 401, "unauthenticated");
    }
    expect(await db.select().from(appTokens)).toEqual([expired.row]);
  });

  it("lastUsedAt は初回と 1 時間以上経過後だけ更新し、期限は延長しない", async () => {
    const user = await createTestUser(db);
    const { row, headers } = await createTestAppToken(db, user.id);
    const getRow = async () => (await db.select().from(appTokens).where(eq(appTokens.id, row!.id)))[0]!;
    const access = () => app.request(v1 + "/me", { headers }, env);

    expect(row!.lastUsedAt).toBeNull();
    expect((await access()).status).toBe(200);
    expect((await getRow()).lastUsedAt).toBeInstanceOf(Date);

    const recent = new Date(Date.now() - 30 * 60 * 1000);
    await db.update(appTokens).set({ lastUsedAt: recent }).where(eq(appTokens.id, row!.id));
    expect((await access()).status).toBe(200);
    expect((await getRow()).lastUsedAt).toEqual(recent);

    const old = new Date(Date.now() - 60 * 60 * 1000);
    await db.update(appTokens).set({ lastUsedAt: old }).where(eq(appTokens.id, row!.id));
    expect((await access()).status).toBe(200);
    const updated = await getRow();
    expect(updated.lastUsedAt!.getTime()).toBeGreaterThan(old.getTime());
    expect(updated.expiresAt).toEqual(row!.expiresAt);
  });

  it("v1 は Cookie を、Web は Bearer を無視する", async () => {
    const signedIn = await createSignedInUser(db);
    const appToken = await createTestAppToken(db, signedIn.user.id);
    await expectError(await app.request(v1 + "/me", { headers: { Cookie: signedIn.cookie } }, env), 401, "unauthenticated");
    const web = await app.request("/api/me", { headers: appToken.headers }, env);
    expect(web.status).toBe(401);
    expect(await web.json()).toMatchObject({ code: "unauthenticated" });
  });

  it.each([v1, v1 + "/", v1 + "/unknown", v1 + "/openapi.json"])(
    "%s は未認証 401、認証後 404 を返し、ヘッダーを適用する",
    async (path) => {
      const user = await createTestUser(db);
      const { headers } = await createTestAppToken(db, user.id);
      const unauthenticated = await app.request(path, {}, env);
      const authenticated = await app.request(path, { headers }, env);
      await expectError(unauthenticated, 401, "unauthenticated");
      await expectError(authenticated, 404, "not_found");
      for (const response of [unauthenticated, authenticated]) {
        expect(response.headers.get("cache-control")).toBe("no-store");
        expect(response.headers.get("x-frame-options")).toBe("DENY");
        expect(response.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
      }
    },
  );

  it("v1 の POST は別オリジンを許容し、Web の CSRF 保護は維持する", async () => {
    const headers = { ...freshIp(), Origin: "https://elsewhere.example" };
    const mobile = await post(v1 + "/auth/register/options", { displayName: "A" }, env, headers);
    expect(mobile.status).toBe(200);
    expect(mobile.headers.get("cache-control")).toBe("no-store");
    expect(mobile.headers.get("x-frame-options")).toBe("DENY");

    const form = { method: "POST", headers, body: new URLSearchParams({ displayName: "A" }) };
    expect((await app.request(v1 + "/auth/login/options", form, env)).status).toBe(200);
    expect((await app.request("/api/auth/login/options", form, env)).status).toBe(403);
  });
});
