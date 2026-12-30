import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import type { MiddlewareHandler } from "hono";
import { createDb } from "../../db";
import type { Database } from "../../db";
import type { Env } from "../../env";
import { resolveAppRelyingParty } from "../../lib/app-origins";
import { ApiError } from "../../lib/http";
import { clientIp, enforceRateLimit } from "../../lib/rate-limit";
import {
  assertRegistrationCode,
  defaultPasskeyName,
  finishAuthentication,
  finishRegistration,
  registrationCodeRequired,
  startAuthentication,
  startRegistration,
} from "../../lib/webauthn";
import type { AuthUser } from "../../middleware/require-user";
import { findUser, issueAppToken, registerUser, revokeAppToken } from "../../services/auth";
import { toMe } from "../../services/me";
import {
  authenticationOptionsSchema,
  authResponseSchema,
  bearerSecurity,
  errorResponse,
  invalidRequest,
  jsonBody,
  jsonResponse,
  loginVerifyInput,
  noContent,
  rateLimited,
  registerOptionsInput,
  registerVerifyInput,
  registrationOptionsSchema,
  unauthenticated,
  unauthorizedResponse,
} from "../schemas";

const authLimit: MiddlewareHandler<Env> = async (c, next) => {
  await enforceRateLimit(c.env.AUTH_RATE_LIMITER, `auth:v1:${clientIp(c.req.raw)}`);
  await next();
};

async function createAuthResponse(db: Database, user: AuthUser, deviceName?: string) {
  const { token, expiresAt } = await issueAppToken(db, user.id, deviceName);
  return { accessToken: token, tokenType: "Bearer" as const, expiresAt: expiresAt.toISOString(), user: toMe(user) };
}

export function registerPublicAuthRoutes(app: OpenAPIHono<Env>) {
  app.openapi(createRoute({
    method: "get",
    path: "/auth/config",
    operationId: "getAuthConfig",
    responses: { 200: jsonResponse("招待コード要否", z.object({ registrationCodeRequired: z.boolean() })) },
  }), (c) => c.json({ registrationCodeRequired: registrationCodeRequired(c.env) }, 200));

  app.openapi(createRoute({
    method: "post",
    path: "/auth/register/options",
    operationId: "getRegistrationOptions",
    middleware: authLimit,
    request: { body: jsonBody(registerOptionsInput) },
    responses: {
      200: jsonResponse("登録オプション", registrationOptionsSchema),
      400: invalidRequest,
      403: errorResponse("invalid_registration_code"),
      429: rateLimited,
    },
  }), async (c) => {
    const { displayName, registrationCode } = c.req.valid("json");
    assertRegistrationCode(c.env, registrationCode);
    const result = await startRegistration(createDb(c.env.DB), resolveAppRelyingParty(c), {
      userId: crypto.randomUUID(),
      userName: displayName,
      displayName,
    });
    return c.json(result, 200);
  });

  app.openapi(createRoute({
    method: "post",
    path: "/auth/register/verify",
    operationId: "verifyRegistration",
    middleware: authLimit,
    request: { body: jsonBody(registerVerifyInput) },
    responses: {
      201: jsonResponse("アカウント登録とトークン発行", authResponseSchema),
      400: errorResponse("invalid_request, challenge_expired, registration_failed"),
      429: rateLimited,
    },
  }), async (c) => {
    const { challengeId, response, deviceName } = c.req.valid("json");
    const db = createDb(c.env.DB);
    const { challenge, passkey } = await finishRegistration(db, resolveAppRelyingParty(c), challengeId, response);
    if (!challenge.displayName || !challenge.userId) {
      throw new ApiError(400, "パスキーを登録できませんでした", "registration_failed");
    }
    const user = await registerUser(db, {
      userId: challenge.userId,
      displayName: challenge.displayName,
      passkey,
      passkeyName: deviceName ?? defaultPasskeyName(c.req.header("user-agent")),
    });
    return c.json(await createAuthResponse(db, user, deviceName), 201);
  });

  app.openapi(createRoute({
    method: "post",
    path: "/auth/login/options",
    operationId: "getLoginOptions",
    middleware: authLimit,
    // OpenAPI の記述にだけ使い、リクエストボディをパースしない。
    request: { body: { required: false, content: { "application/json": { schema: { type: "object" } } } } },
    responses: { 200: jsonResponse("ログインオプション", authenticationOptionsSchema), 429: rateLimited },
  }), async (c) => {
    return c.json(await startAuthentication(createDb(c.env.DB), resolveAppRelyingParty(c)), 200);
  });

  app.openapi(createRoute({
    method: "post",
    path: "/auth/login/verify",
    operationId: "verifyLogin",
    middleware: authLimit,
    request: { body: jsonBody(loginVerifyInput) },
    responses: {
      200: jsonResponse("トークン発行", authResponseSchema),
      400: errorResponse("invalid_request, challenge_expired"),
      401: unauthorizedResponse("unknown_passkey, authentication_failed, unknown_user"),
      429: rateLimited,
    },
  }), async (c) => {
    const { challengeId, response, deviceName } = c.req.valid("json");
    const db = createDb(c.env.DB);
    const { userId } = await finishAuthentication(db, resolveAppRelyingParty(c), challengeId, response);
    const user = await findUser(db, userId);
    if (!user) throw new ApiError(401, "アカウントが見つかりません", "unknown_user");
    return c.json(await createAuthResponse(db, user, deviceName), 200);
  });
}

export function registerSessionRoute(app: OpenAPIHono<Env>) {
  app.openapi(createRoute({
    method: "delete",
    path: "/auth/session",
    operationId: "revokeSession",
    security: bearerSecurity,
    responses: { 204: noContent, 401: unauthenticated },
  }), async (c) => {
    await revokeAppToken(createDb(c.env.DB), c.get("appToken"));
    return c.body(null, 204);
  });
}
