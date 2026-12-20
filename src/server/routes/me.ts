import { and, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { displayNameSchema } from "../../shared/schemas";
import type { Me, Passkey } from "../../shared/types";
import { createDb } from "../db";
import { passkeys, users } from "../db/schema";
import type { Env } from "../env";
import { ApiError, notFound, parseJson } from "../lib/http";
import { defaultPasskeyName, finishRegistration, registrationResponseSchema, startRegistration } from "../lib/webauthn";

const updateMeInput = z.object({ displayName: displayNameSchema });
const passkeyNameSchema = z.string().trim().min(1, { message: "名前を入力してください" }).max(40, { message: "名前は 40 文字以内で入力してください" });
const addPasskeyInput = z.object({ response: registrationResponseSchema });
const renamePasskeyInput = z.object({ name: passkeyNameSchema });

export const meRoutes = new Hono<Env>();

meRoutes.get("/me", (c) => {
  const user = c.get("user");
  const me: Me = { id: user.id, displayName: user.displayName, createdAt: user.createdAt.toISOString() };
  return c.json(me);
});

meRoutes.patch("/me", async (c) => {
  const { displayName } = await parseJson(c, updateMeInput);
  const user = c.get("user");
  await createDb(c.env.DB).update(users).set({ displayName, updatedAt: new Date() }).where(eq(users.id, user.id));
  const me: Me = { id: user.id, displayName, createdAt: user.createdAt.toISOString() };
  return c.json(me);
});

meRoutes.get("/me/passkeys", async (c) => {
  const rows = await createDb(c.env.DB)
    .select()
    .from(passkeys)
    .where(eq(passkeys.userId, c.get("user").id))
    .orderBy(passkeys.createdAt);
  const items: Passkey[] = rows.map((row) => ({
    id: row.id,
    name: row.name,
    deviceType: row.deviceType,
    backedUp: row.backedUp,
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  }));
  return c.json({ items });
});

/** ログイン中に別の端末・パスワードマネージャー用のパスキーを追加する。 */
meRoutes.post("/me/passkeys/options", async (c) => {
  const user = c.get("user");
  const options = await startRegistration(c, createDb(c.env.DB), { userId: user.id, userName: user.displayName });
  return c.json(options);
});

meRoutes.post("/me/passkeys/verify", async (c) => {
  const { response } = await parseJson(c, addPasskeyInput);
  const db = createDb(c.env.DB);
  const user = c.get("user");
  const { challenge, passkey } = await finishRegistration(c, db, response);
  if (challenge.userId !== user.id || challenge.displayName) {
    throw new ApiError(400, "パスキーを登録できませんでした", "registration_failed");
  }
  await db.insert(passkeys).values({ ...passkey, name: defaultPasskeyName(c.req.header("user-agent")) });
  return c.body(null, 201);
});

meRoutes.patch("/me/passkeys/:id", async (c) => {
  const { name } = await parseJson(c, renamePasskeyInput);
  const [updated] = await createDb(c.env.DB)
    .update(passkeys)
    .set({ name })
    .where(and(eq(passkeys.id, c.req.param("id")), eq(passkeys.userId, c.get("user").id)))
    .returning({ id: passkeys.id });
  if (!updated) throw notFound("パスキーが見つかりません");
  return c.body(null, 204);
});

meRoutes.delete("/me/passkeys/:id", async (c) => {
  const db = createDb(c.env.DB);
  const userId = c.get("user").id;
  const id = c.req.param("id");
  // 「最後の 1 つは消さない」を 1 文で判定し、同時削除で 0 個になるのを防ぐ
  const [deleted] = await db
    .delete(passkeys)
    .where(
      and(
        eq(passkeys.id, id),
        eq(passkeys.userId, userId),
        sql`(select count(*) from ${passkeys} where ${passkeys.userId} = ${userId}) > 1`,
      ),
    )
    .returning({ id: passkeys.id });
  if (deleted) return c.body(null, 204);

  const [exists] = await db
    .select({ id: passkeys.id })
    .from(passkeys)
    .where(and(eq(passkeys.id, id), eq(passkeys.userId, userId)))
    .limit(1);
  if (!exists) throw notFound("パスキーが見つかりません");
  throw new ApiError(409, "最後のパスキーは削除できません", "last_passkey");
});
