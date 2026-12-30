import { z } from "@hono/zod-openapi";
import type { MiddlewareHandler } from "hono";
import {
  checkinInputSchema,
  checkinUpdateSchema,
  displayNameSchema,
  emojiSchema,
  movieUrlSchema,
  ratingSchema,
  reactionInputSchema,
} from "../../shared/schemas";
import type { Env } from "../env";
import { enforceRateLimit } from "../lib/rate-limit";
import { authenticationResponseSchema, registrationResponseSchema } from "../lib/webauthn";

export const errorSchema = z.object({ error: z.string(), code: z.string() }).openapi("ErrorResponse");

const userFields = { id: z.string(), displayName: z.string() };
export const userSummarySchema = z.object(userFields).openapi("UserSummary");
export const meSchema = z.object({ ...userFields, createdAt: z.iso.datetime() }).openapi("Me");
export const userProfileSchema = z.object({
  ...userFields,
  createdAt: z.iso.datetime(),
  checkinCount: z.number().int().nonnegative(),
}).openapi("UserProfile");

const tokenTypeSchema = z.enum(["Bearer"]).openapi("TokenType");
export const authResponseSchema = z.object({
  accessToken: z.string().openapi({ description: "cat_ に続く 32 バイト乱数の base64url" }),
  tokenType: tokenTypeSchema,
  expiresAt: z.iso.datetime(),
  user: meSchema,
}).openapi("AuthResponse");

const passkeyDeviceTypeSchema = z.enum(["singleDevice", "multiDevice"]).openapi("PasskeyDeviceType");
export const passkeySchema = z.object({
  id: z.string(),
  name: z.string(),
  deviceType: passkeyDeviceTypeSchema,
  backedUp: z.boolean(),
  createdAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime().nullable(),
}).openapi("Passkey");

export const movieSchema = z.object({
  id: z.string(),
  url: z.string(),
  title: z.string(),
  imageUrl: z.string().nullable(),
  description: z.string().nullable(),
}).openapi("Movie");

const emojiDescription = "単一の RGI 絵文字（ZWJ 結合・肌色修飾・国旗を含む 1 絵文字）";
const emoji = emojiSchema.meta({ type: "string", minLength: 1, maxLength: 32, description: emojiDescription });
const reactionSummarySchema = z.object({
  emoji,
  count: z.number().int().positive(),
  mine: z.boolean(),
}).openapi("ReactionSummary");

export const reactionsSchema = z.object({
  reactions: z.array(reactionSummarySchema),
});

export const checkinSchema = z.object({
  id: z.string(),
  user: userSummarySchema,
  movie: movieSchema,
  theaterName: z.string(),
  rating: ratingSchema,
  review: z.string(),
  watchedOn: z.iso.date(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  ...reactionsSchema.shape,
}).openapi("Checkin");

export const checkinPageSchema = z.object({
  items: z.array(checkinSchema),
  nextCursor: z.string().nullable(),
}).openapi("CheckinPage");

const movieUrl = movieUrlSchema.meta({
  type: "string",
  format: "uri",
  maxLength: 2048,
  description: "映画.com の HTTPS URL。eiga.com 配下のみ。ポート・認証情報は使用できません。クエリとハッシュは除去します。",
});
export const moviePreviewInput = z.object({ url: movieUrl });
export const checkinCreateInput = checkinInputSchema.extend({ movieUrl });
export const checkinEditInput = checkinUpdateSchema;
export const reactionInput = reactionInputSchema.extend({ emoji });
export const idParams = z.object({ id: z.string() });
export const reactionParams = idParams.extend({ emoji });
export const checkinListQuery = z.object({
  cursor: z.string().max(400).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  userId: z.string().min(1).max(100).optional(),
});

export const updateMeInput = z.object({ displayName: displayNameSchema });
export const registerOptionsInput = updateMeInput.extend({ registrationCode: z.string().max(200).optional() });
const challengeId = z.string().min(1).max(100);
const name = z.string().trim().min(1, { message: "名前を入力してください" }).max(40, { message: "名前は 40 文字以内で入力してください" });

// SimpleWebAuthn が応答の中身を検証する。OpenAPI にはクライアントが送る各フィールドを明示する。
const stringField = { type: "string" } as const;
const credentialProperties = {
  id: { ...stringField, minLength: 1, maxLength: 1024 },
  rawId: { ...stringField, minLength: 1, maxLength: 1024 },
  type: { $ref: "#/components/schemas/WebAuthnCredentialType" },
  authenticatorAttachment: stringField,
  clientExtensionResults: { type: "object", additionalProperties: true, default: {} },
};
const credentialEnvelope = {
  type: "object",
  required: ["id", "rawId", "type", "response"],
  additionalProperties: true,
};
const clientDataJSON = { ...stringField, maxLength: 10_000 };

export const registerVerifyInput = z.object({
  challengeId,
  response: registrationResponseSchema.meta({
    id: "RegistrationResponseJSON",
    ...credentialEnvelope,
    properties: {
      ...credentialProperties,
      response: {
        type: "object",
        required: ["clientDataJSON", "attestationObject"],
        additionalProperties: true,
        properties: {
          clientDataJSON,
          attestationObject: stringField,
          authenticatorData: stringField,
          transports: { type: "array", items: stringField },
          publicKeyAlgorithm: { type: "integer" },
          publicKey: stringField,
        },
      },
    },
  }),
  deviceName: name.optional(),
});
export const loginVerifyInput = z.object({
  challengeId,
  response: authenticationResponseSchema.meta({
    id: "AuthenticationResponseJSON",
    ...credentialEnvelope,
    properties: {
      ...credentialProperties,
      response: {
        type: "object",
        required: ["clientDataJSON", "authenticatorData", "signature"],
        additionalProperties: true,
        properties: { clientDataJSON, authenticatorData: stringField, signature: stringField, userHandle: stringField },
      },
    },
  }),
  deviceName: name.optional(),
});
export const addPasskeyInput = registerVerifyInput.omit({ deviceName: true }).extend({ name: name.optional() });
export const renamePasskeyInput = z.object({ name });

export const registrationOptionsSchema = z.object({
  challengeId,
  options: z.looseObject({}).openapi({
    type: "object", additionalProperties: true, description: "SimpleWebAuthn PublicKeyCredentialCreationOptionsJSON",
  }),
}).openapi("RegistrationOptions");
export const authenticationOptionsSchema = z.object({
  challengeId,
  options: z.looseObject({}).openapi({
    type: "object", additionalProperties: true, description: "SimpleWebAuthn PublicKeyCredentialRequestOptionsJSON",
  }),
}).openapi("AuthenticationOptions");

export const bearerSecurity = [{ bearerAuth: [] }];

export const writeLimit: MiddlewareHandler<Env> = async (c, next) => {
  await enforceRateLimit(c.env.WRITE_RATE_LIMITER, `write:${c.get("user").id}`);
  await next();
};

export const revokeLimit: MiddlewareHandler<Env> = async (c, next) => {
  await enforceRateLimit(c.env.WRITE_RATE_LIMITER, `revoke:${c.get("user").id}`);
  await next();
};

export function jsonBody<T extends z.ZodType>(schema: T) {
  return { required: true, content: { "application/json": { schema } } };
}

export function jsonResponse<T extends z.ZodType>(description: string, schema: T) {
  return { description, content: { "application/json": { schema } } };
}

export function errorResponse(description: string) {
  return jsonResponse(description, errorSchema);
}

export function unauthorizedResponse(description = "unauthenticated") {
  return {
    ...errorResponse(description),
    headers: { "WWW-Authenticate": { schema: { type: "string" as const }, description: "Bearer" } },
  };
}

export const invalidRequest = errorResponse("invalid_request");
export const unauthenticated = unauthorizedResponse();
export const notFoundResponse = errorResponse("not_found");
export const rateLimited = errorResponse("rate_limited");
export const ogpFailed = errorResponse("ogp_failed");
export const noContent = { description: "No Content" };
