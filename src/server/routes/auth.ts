import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import { displayNameSchema } from "../../shared/schemas";
import { createDb } from "../db";
import type { Env } from "../env";
import { ApiError, parseJson } from "../lib/http";
import { clientIp, enforceRateLimit } from "../lib/rate-limit";
import { createSession, destroySession, isSecureRequest } from "../lib/session";
import {
  assertRegistrationCode,
  CHALLENGE_TTL_MS,
  authenticationResponseSchema,
  defaultPasskeyName,
  finishAuthentication,
  finishRegistration,
  registrationCodeRequired,
  registrationResponseSchema,
  startAuthentication,
  startRegistration,
} from "../lib/webauthn";
import { findUser, registerUser } from "../services/auth";
import { toMe } from "../services/me";

const CHALLENGE_COOKIE = "cl_challenge";

/** API と SPA が共有するオリジンを Web のパスキー検証に使う。 */
export function relyingParty(c: Context<Env>) {
  const url = new URL(c.req.url);
  return { rpID: url.hostname, origins: url.origin };
}

export function setChallengeCookie(c: Context<Env>, id: string) {
  setCookie(c, CHALLENGE_COOKIE, id, {
    path: "/api",
    httpOnly: true,
    secure: isSecureRequest(c),
    sameSite: "Strict",
    maxAge: CHALLENGE_TTL_MS / 1000,
  });
}

export function takeChallengeCookie(c: Context<Env>): string {
  const id = getCookie(c, CHALLENGE_COOKIE);
  clearChallengeCookie(c);
  if (!id) throw new ApiError(400, "操作の有効期限が切れました。もう一度やり直してください", "challenge_expired");
  return id;
}

export function clearChallengeCookie(c: Context<Env>) {
  deleteCookie(c, CHALLENGE_COOKIE, { path: "/api", secure: isSecureRequest(c) });
}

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
authRoutes.get("/auth/config", (c) => c.json({ registrationCodeRequired: registrationCodeRequired(c.env) }));

/** 新規登録: 表示名(と招待コード)を受け取り、パスキー作成用のオプションを返す。 */
authRoutes.post("/auth/register/options", async (c) => {
  const input = await parseJson(c, registerOptionsInput);
  assertRegistrationCode(c.env, input.registrationCode);
  const db = createDb(c.env.DB);
  const { options, challengeId } = await startRegistration(db, relyingParty(c), {
    userId: crypto.randomUUID(),
    userName: input.displayName,
    displayName: input.displayName,
  });
  setChallengeCookie(c, challengeId);
  return c.json(options);
});

authRoutes.post("/auth/register/verify", async (c) => {
  const { response } = await parseJson(c, registerVerifyInput);
  const db = createDb(c.env.DB);
  const { challenge, passkey } = await finishRegistration(db, relyingParty(c), takeChallengeCookie(c), response);
  if (!challenge.displayName || !challenge.userId) {
    throw new ApiError(400, "パスキーを登録できませんでした", "registration_failed");
  }

  const user = await registerUser(db, {
    userId: challenge.userId,
    displayName: challenge.displayName,
    passkey,
    passkeyName: defaultPasskeyName(c.req.header("user-agent")),
  });
  await createSession(c, db, user.id);
  return c.json(toMe(user), 201);
});

authRoutes.post("/auth/login/options", async (c) => {
  const db = createDb(c.env.DB);
  const { options, challengeId } = await startAuthentication(db, relyingParty(c));
  setChallengeCookie(c, challengeId);
  return c.json(options);
});

authRoutes.post("/auth/login/verify", async (c) => {
  const { response } = await parseJson(c, loginVerifyInput);
  const db = createDb(c.env.DB);
  const { userId } = await finishAuthentication(db, relyingParty(c), takeChallengeCookie(c), response);
  const user = await findUser(db, userId);
  if (!user) throw new ApiError(401, "アカウントが見つかりません", "unknown_user");
  await createSession(c, db, user.id);

  return c.json(toMe(user));
});

authRoutes.delete("/auth/session", async (c) => {
  await destroySession(c, createDb(c.env.DB));
  return c.body(null, 204);
});
