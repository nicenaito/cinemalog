import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { displayNameSchema } from "../../shared/schemas";
import type { Me } from "../../shared/types";
import { createDb } from "../db";
import { passkeys, users } from "../db/schema";
import type { Env } from "../env";
import { ApiError, parseJson } from "../lib/http";
import { clientIp, enforceRateLimit } from "../lib/rate-limit";
import { createSession, destroySession } from "../lib/session";
import {
  assertRegistrationCode,
  authenticationResponseSchema,
  defaultPasskeyName,
  finishAuthentication,
  finishRegistration,
  registrationResponseSchema,
  startAuthentication,
  startRegistration,
} from "../lib/webauthn";

const registerOptionsInput = z.object({
  displayName: displayNameSchema,
  registrationCode: z.string().max(200).optional(),
});
const registerVerifyInput = z.object({ response: registrationResponseSchema });
const loginVerifyInput = z.object({ response: authenticationResponseSchema });

export const authRoutes = new Hono<Env>();

authRoutes.use("/auth/*", async (c, next) => {
  if (c.req.method === "POST") await enforceRateLimit(c.env.AUTH_RATE_LIMITER, `auth:${clientIp(c.req.raw)}`);
  await next();
});

/** 登録画面の表示用。招待コードの値そのものは返さない。 */
authRoutes.get("/auth/config", (c) => c.json({ registrationCodeRequired: Boolean(c.env.REGISTRATION_CODE) }));

/** 新規登録: 表示名(と招待コード)を受け取り、パスキー作成用のオプションを返す。 */
authRoutes.post("/auth/register/options", async (c) => {
  const input = await parseJson(c, registerOptionsInput);
  assertRegistrationCode(c.env.REGISTRATION_CODE, input.registrationCode);
  const db = createDb(c.env.DB);
  const options = await startRegistration(c, db, {
    userId: crypto.randomUUID(),
    userName: input.displayName,
    displayName: input.displayName,
  });
  return c.json(options);
});

authRoutes.post("/auth/register/verify", async (c) => {
  const { response } = await parseJson(c, registerVerifyInput);
  const db = createDb(c.env.DB);
  const { challenge, passkey } = await finishRegistration(c, db, response);
  if (!challenge.displayName || !challenge.userId) {
    throw new ApiError(400, "パスキーを登録できませんでした", "registration_failed");
  }

  const now = new Date();
  await db.batch([
    db.insert(users).values({ id: challenge.userId, displayName: challenge.displayName, createdAt: now, updatedAt: now }),
    db.insert(passkeys).values({ ...passkey, name: defaultPasskeyName(c.req.header("user-agent")), lastUsedAt: now }),
  ]);
  await createSession(c, db, challenge.userId);

  const me: Me = { id: challenge.userId, displayName: challenge.displayName, createdAt: now.toISOString() };
  return c.json(me, 201);
});

authRoutes.post("/auth/login/options", async (c) => {
  const db = createDb(c.env.DB);
  return c.json(await startAuthentication(c, db));
});

authRoutes.post("/auth/login/verify", async (c) => {
  const { response } = await parseJson(c, loginVerifyInput);
  const db = createDb(c.env.DB);
  const { userId } = await finishAuthentication(c, db, response);
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw new ApiError(401, "アカウントが見つかりません", "unknown_user");
  await createSession(c, db, user.id);

  const me: Me = { id: user.id, displayName: user.displayName, createdAt: user.createdAt.toISOString() };
  return c.json(me);
});

authRoutes.delete("/auth/session", async (c) => {
  await destroySession(c, createDb(c.env.DB));
  return c.body(null, 204);
});
