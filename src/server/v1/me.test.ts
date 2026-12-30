import type { PublicKeyCredentialCreationOptionsJSON } from "@simplewebauthn/server";
import { env } from "cloudflare:test";
import { beforeEach, expect, it, vi } from "vitest";
import { clearDatabase, createDb, createSignedInUser, createTestAppToken, createTestPasskey, createTestUser } from "../../../test/helpers";
import { createWebAuthnAuthenticator } from "../../../test/webauthn-authenticator";
import app from "../index";

const db = createDb(env.DB);
const path = "/api/v1/me";

function request(suffix: string, headers: Record<string, string>, method = "GET", body?: unknown) {
  return app.request(path + suffix, {
    method,
    headers: body === undefined ? headers : { ...headers, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }, env);
}

async function setupUser() {
  const user = await createTestUser(db);
  const { headers } = await createTestAppToken(db, user.id);
  return { user, headers };
}

async function addOptions(headers: Record<string, string>) {
  const response = await request("/passkeys/options", headers, "POST");
  expect(response.status).toBe(200);
  expect(response.headers.get("set-cookie")).toBeNull();
  return response.json<{ challengeId: string; options: PublicKeyCredentialCreationOptionsJSON }>();
}

beforeEach(async () => {
  await clearDatabase(db);
});

it("自分の情報を取得し、表示名を更新できる", async () => {
  const { user, headers } = await setupUser();
  const profile = { id: user.id, displayName: user.displayName, createdAt: user.createdAt.toISOString() };
  const original = await request("", headers);
  expect(original.status).toBe(200);
  expect(await original.json()).toEqual(profile);

  const updated = await request("", headers, "PATCH", { displayName: "  映画好き  " });
  expect(updated.status).toBe(200);
  expect(await updated.json()).toEqual({ ...profile, displayName: "映画好き" });
  expect(await (await request("", headers)).json()).toEqual({ ...profile, displayName: "映画好き" });

  const invalid = await request("", headers, "PATCH", { displayName: " " });
  expect(invalid.status).toBe(400);
  expect(await invalid.json()).toMatchObject({ code: "invalid_request" });
});

it("Bearer からの全端末ログアウトで Web セッションと本人の全トークンを失効させる", async () => {
  const { user, cookie } = await createSignedInUser(db);
  const { headers } = await createTestAppToken(db, user.id);
  const secondToken = await createTestAppToken(db, user.id);
  const other = await setupUser();

  const revoked = await request("/sessions", headers, "DELETE");
  expect(revoked.status).toBe(204);
  expect(await revoked.text()).toBe("");
  expect(revoked.headers.getSetCookie()).toEqual([]);
  expect((await app.request("/api/me", { headers: { Cookie: cookie } }, env)).status).toBe(401);
  expect((await request("", secondToken.headers)).status).toBe(401);
  expect((await request("", other.headers)).status).toBe(200);

  const retry = await request("/sessions", headers, "DELETE");
  expect(retry.status).toBe(401);
  expect(retry.headers.get("WWW-Authenticate")).toBe("Bearer");
  expect(await retry.json()).toMatchObject({ code: "unauthenticated" });
});

it("v1 の全端末ログアウトは Web と同じ専用キーで制限し、429 では失効させない", async () => {
  const { user, cookie } = await createSignedInUser(db);
  const { headers } = await createTestAppToken(db, user.id);
  const limit = vi.fn(async () => ({ success: false }));
  const response = await app.request(`${path}/sessions`, { method: "DELETE", headers }, {
    ...env, WRITE_RATE_LIMITER: { limit },
  });

  expect(response.status).toBe(429);
  expect(await response.json()).toMatchObject({ code: "rate_limited" });
  expect(limit).toHaveBeenCalledExactlyOnceWith({ key: `revoke:${user.id}` });
  expect((await request("", headers)).status).toBe(200);
  expect((await app.request("/api/me", { headers: { Cookie: cookie } }, env)).status).toBe(200);
});

it("パスキーを追加し、メタ情報だけを返し、名前変更と削除ができる", async () => {
  const { user, headers } = await setupUser();
  const existing = await createTestPasskey(db, user.id);
  const authenticator = await createWebAuthnAuthenticator();
  const { challengeId, options } = await addOptions(headers);
  expect(options.excludeCredentials).toContainEqual(expect.objectContaining({ id: existing.id }));

  const response = await request("/passkeys/verify", headers, "POST", {
    challengeId, response: await authenticator.register(options, "http://localhost"), name: " iPhone 16 Pro ",
  });
  expect(response.status).toBe(201);
  const added = await response.json();
  expect(added).toEqual({
    id: authenticator.id, name: "iPhone 16 Pro", deviceType: "multiDevice", backedUp: true,
    createdAt: expect.any(String), lastUsedAt: null,
  });
  const list = await request("/passkeys", headers);
  expect(list.status).toBe(200);
  expect(await list.json()).toEqual({ items: [
    {
      id: existing.id, name: existing.name, deviceType: existing.deviceType, backedUp: existing.backedUp,
      createdAt: existing.createdAt.toISOString(), lastUsedAt: null,
    },
    added,
  ] });

  const path = `/passkeys/${authenticator.id}`;
  const renamed = await request(path, headers, "PATCH", { name: "新しい名前" });
  expect(renamed.status).toBe(204);
  expect(await renamed.text()).toBe("");
  expect(await (await request("/passkeys", headers)).json()).toMatchObject({
    items: [expect.objectContaining({ id: existing.id }), { ...added as object, name: "新しい名前" }],
  });
  expect((await request(path, headers, "DELETE")).status).toBe(204);
  const last = await request(`/passkeys/${existing.id}`, headers, "DELETE");
  expect(last.status).toBe(409);
  expect(await last.json()).toMatchObject({ code: "last_passkey" });
});

it("他人のパスキーは変更・削除できない", async () => {
  const { headers } = await setupUser();
  const other = await createTestUser(db);
  const passkey = await createTestPasskey(db, other.id);
  for (const method of ["PATCH", "DELETE"]) {
    const response = await request(`/passkeys/${passkey.id}`, headers, method, method === "PATCH" ? { name: "変更" } : undefined);
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: "not_found" });
  }
});

it("パスキー追加の verify に challengeId がなければ invalid_request を返す", async () => {
  const { headers } = await setupUser();
  const { options } = await addOptions(headers);
  const authenticator = await createWebAuthnAuthenticator();
  const response = await request("/passkeys/verify", headers, "POST", {
    response: await authenticator.register(options, "http://localhost"),
  });
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({ code: "invalid_request" });
});

it("新規登録とパスキー追加のチャレンジの取り違えや他人のチャレンジを拒否する", async () => {
  const { headers } = await setupUser();
  const other = await setupUser();
  const authenticator = await createWebAuthnAuthenticator();
  const ownOptions = await addOptions(headers);
  const headersJson = { "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.201" };

  const register = await app.request("/api/v1/auth/register/verify", {
    method: "POST", headers: headersJson, body: JSON.stringify({
      challengeId: ownOptions.challengeId, response: await authenticator.register(ownOptions.options, "http://localhost"),
    }),
  }, env);
  expect(register.status).toBe(400);
  expect(await register.json()).toMatchObject({ code: "registration_failed" });

  const registerOptions = await app.request("/api/v1/auth/register/options", {
    method: "POST", headers: headersJson, body: JSON.stringify({ displayName: "新規登録" }),
  }, env);
  expect(registerOptions.status).toBe(200);
  const registration = await registerOptions.json<{ challengeId: string; options: PublicKeyCredentialCreationOptionsJSON }>();

  for (const { challengeId, options } of [registration, await addOptions(other.headers)]) {
    const response = await request("/passkeys/verify", headers, "POST", {
      challengeId, response: await authenticator.register(options, "http://localhost"),
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "registration_failed" });
  }
});
