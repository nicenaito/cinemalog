import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { clearDatabase, createDb, createSignedInUser, createTestPasskey } from "../../../test/helpers";
import { passkeys } from "../db/schema";
import app from "../index";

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
