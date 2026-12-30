import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { createDb } from "../../db";
import type { Env } from "../../env";
import { resolveAppRelyingParty } from "../../lib/app-origins";
import { ApiError } from "../../lib/http";
import { defaultPasskeyName, finishRegistration, startRegistration } from "../../lib/webauthn";
import { revokeAllSessions } from "../../services/auth";
import { addPasskey, deleteAccount, deletePasskey, listPasskeys, renamePasskey, toMe, updateDisplayName } from "../../services/me";
import {
  addPasskeyInput,
  bearerSecurity,
  errorResponse,
  idParams,
  invalidRequest,
  jsonBody,
  jsonResponse,
  meSchema,
  noContent,
  notFoundResponse,
  passkeySchema,
  rateLimited,
  registrationOptionsSchema,
  renamePasskeyInput,
  revokeLimit,
  unauthenticated,
  updateMeInput,
  writeLimit,
} from "../schemas";

export function registerMeRoutes(app: OpenAPIHono<Env>) {
  app.openapi(createRoute({
    method: "get",
    path: "/me",
    operationId: "getMe",
    security: bearerSecurity,
    responses: { 200: jsonResponse("自分のアカウント", meSchema), 401: unauthenticated },
  }), (c) => c.json(toMe(c.get("user")), 200));

  app.openapi(createRoute({
    method: "patch",
    path: "/me",
    operationId: "updateMe",
    security: bearerSecurity,
    middleware: writeLimit,
    request: { body: jsonBody(updateMeInput) },
    responses: { 200: jsonResponse("更新したアカウント", meSchema), 400: invalidRequest, 401: unauthenticated, 429: rateLimited },
  }), async (c) => {
    const { displayName } = c.req.valid("json");
    return c.json(await updateDisplayName(createDb(c.env.DB), c.get("user"), displayName), 200);
  });

  app.openapi(createRoute({
    method: "delete",
    path: "/me",
    operationId: "deleteMe",
    security: bearerSecurity,
    middleware: writeLimit,
    responses: { 204: noContent, 401: unauthenticated, 429: rateLimited },
  }), async (c) => {
    await deleteAccount(createDb(c.env.DB), c.get("user").id);
    return c.body(null, 204);
  });

  app.openapi(createRoute({
    method: "delete",
    path: "/me/sessions",
    operationId: "revokeAllSessions",
    security: bearerSecurity,
    middleware: revokeLimit,
    responses: { 204: noContent, 401: unauthenticated, 429: rateLimited },
  }), async (c) => {
    await revokeAllSessions(createDb(c.env.DB), c.get("user").id);
    return c.body(null, 204);
  });

  app.openapi(createRoute({
    method: "get",
    path: "/me/passkeys",
    operationId: "listPasskeys",
    security: bearerSecurity,
    responses: {
      200: jsonResponse("登録済みパスキー", z.object({ items: z.array(passkeySchema) })),
      401: unauthenticated,
    },
  }), async (c) => {
    const items = await listPasskeys(createDb(c.env.DB), c.get("user").id);
    return c.json({ items }, 200);
  });

  app.openapi(createRoute({
    method: "post",
    path: "/me/passkeys/options",
    operationId: "getAddPasskeyOptions",
    security: bearerSecurity,
    middleware: writeLimit,
    request: { body: { required: false, content: { "application/json": { schema: { type: "object" } } } } },
    responses: { 200: jsonResponse("登録オプション", registrationOptionsSchema), 401: unauthenticated, 429: rateLimited },
  }), async (c) => {
    const user = c.get("user");
    const result = await startRegistration(createDb(c.env.DB), resolveAppRelyingParty(c), {
      userId: user.id,
      userName: user.displayName,
    });
    return c.json(result, 200);
  });

  app.openapi(createRoute({
    method: "post",
    path: "/me/passkeys/verify",
    operationId: "verifyAddedPasskey",
    security: bearerSecurity,
    middleware: writeLimit,
    request: { body: jsonBody(addPasskeyInput) },
    responses: {
      201: jsonResponse("追加したパスキー", passkeySchema),
      400: errorResponse("invalid_request, challenge_expired, registration_failed"),
      401: unauthenticated,
      429: rateLimited,
    },
  }), async (c) => {
    const { challengeId, response, name } = c.req.valid("json");
    const db = createDb(c.env.DB);
    const { challenge, passkey } = await finishRegistration(db, resolveAppRelyingParty(c), challengeId, response);
    if (challenge.userId !== c.get("user").id || challenge.displayName !== null) {
      throw new ApiError(400, "パスキーを登録できませんでした", "registration_failed");
    }
    return c.json(await addPasskey(db, passkey, name ?? defaultPasskeyName(c.req.header("user-agent"))), 201);
  });

  app.openapi(createRoute({
    method: "patch",
    path: "/me/passkeys/{id}",
    operationId: "renamePasskey",
    security: bearerSecurity,
    middleware: writeLimit,
    request: { params: idParams, body: jsonBody(renamePasskeyInput) },
    responses: { 204: noContent, 400: invalidRequest, 401: unauthenticated, 404: notFoundResponse, 429: rateLimited },
  }), async (c) => {
    const { id } = c.req.valid("param");
    const { name } = c.req.valid("json");
    await renamePasskey(createDb(c.env.DB), c.get("user").id, id, name);
    return c.body(null, 204);
  });

  app.openapi(createRoute({
    method: "delete",
    path: "/me/passkeys/{id}",
    operationId: "deletePasskey",
    security: bearerSecurity,
    middleware: writeLimit,
    request: { params: idParams },
    responses: { 204: noContent, 401: unauthenticated, 404: notFoundResponse, 409: errorResponse("last_passkey"), 429: rateLimited },
  }), async (c) => {
    await deletePasskey(createDb(c.env.DB), c.get("user").id, c.req.valid("param").id);
    return c.body(null, 204);
  });
}
