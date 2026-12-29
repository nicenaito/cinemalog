import { Hono } from "hono";
import { z } from "zod";
import { displayNameSchema } from "../../shared/schemas";
import { createDb } from "../db";
import type { Env } from "../env";
import { ApiError, parseJson } from "../lib/http";
import { defaultPasskeyName, finishRegistration, registrationResponseSchema, startRegistration } from "../lib/webauthn";

import { addPasskey, deletePasskey, listPasskeys, renamePasskey, toMe, updateDisplayName } from "../services/me";
import { relyingParty, setChallengeCookie, takeChallengeCookie } from "./auth";

const updateMeInput = z.object({ displayName: displayNameSchema });
const passkeyNameSchema = z.string().trim().min(1, { message: "名前を入力してください" }).max(40, { message: "名前は 40 文字以内で入力してください" });
const addPasskeyInput = z.object({ response: registrationResponseSchema });
const renamePasskeyInput = z.object({ name: passkeyNameSchema });

export const meRoutes = new Hono<Env>();

meRoutes.get("/me", (c) => c.json(toMe(c.get("user"))));

meRoutes.patch("/me", async (c) => {
  const { displayName } = await parseJson(c, updateMeInput);
  return c.json(await updateDisplayName(createDb(c.env.DB), c.get("user"), displayName));
});

meRoutes.get("/me/passkeys", async (c) => {
  return c.json({ items: await listPasskeys(createDb(c.env.DB), c.get("user").id) });
});

/** ログイン中に別の端末・パスワードマネージャー用のパスキーを追加する。 */
meRoutes.post("/me/passkeys/options", async (c) => {
  const user = c.get("user");
  const { options, challengeId } = await startRegistration(createDb(c.env.DB), relyingParty(c), {
    userId: user.id,
    userName: user.displayName,
  });
  setChallengeCookie(c, challengeId);
  return c.json(options);
});

meRoutes.post("/me/passkeys/verify", async (c) => {
  const { response } = await parseJson(c, addPasskeyInput);
  const db = createDb(c.env.DB);
  const user = c.get("user");
  const { challenge, passkey } = await finishRegistration(db, relyingParty(c), takeChallengeCookie(c), response);
  if (challenge.userId !== user.id || challenge.displayName) {
    throw new ApiError(400, "パスキーを登録できませんでした", "registration_failed");
  }
  await addPasskey(db, passkey, defaultPasskeyName(c.req.header("user-agent")));
  return c.body(null, 201);
});

meRoutes.patch("/me/passkeys/:id", async (c) => {
  const { name } = await parseJson(c, renamePasskeyInput);
  await renamePasskey(createDb(c.env.DB), c.get("user").id, c.req.param("id"), name);
  return c.body(null, 204);
});

meRoutes.delete("/me/passkeys/:id", async (c) => {
  await deletePasskey(createDb(c.env.DB), c.get("user").id, c.req.param("id"));
  return c.body(null, 204);
});
