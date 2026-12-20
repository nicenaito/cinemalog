import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";
import { and, eq, lt } from "drizzle-orm";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import type { Database } from "../db";
import { authChallenges, passkeys } from "../db/schema";
import { ApiError } from "./http";
import { isSecureRequest } from "./session";

const RP_NAME = "CinemaLog";
const CHALLENGE_COOKIE = "cl_challenge";
const CHALLENGE_TTL_MS = 5 * 60 * 1000;

type ChallengeKind = "registration" | "authentication";

/**
 * RP ID とオリジンはリクエスト先から決める。API と SPA は同じ Worker から同一オリジンで
 * 配信されるため、ブラウザが見ているページのオリジンと一致する。
 */
export function relyingParty(c: Context) {
  const url = new URL(c.req.url);
  return { rpID: url.hostname, origin: url.origin };
}

/** WebAuthn のレスポンスは中身を SimpleWebAuthn が検証するので、ここでは形だけ確かめる。 */
const credentialResponseSchema = z.looseObject({
  id: z.string().min(1).max(1024),
  rawId: z.string().min(1).max(1024),
  type: z.literal("public-key"),
  response: z.looseObject({ clientDataJSON: z.string().max(10_000) }),
  clientExtensionResults: z.looseObject({}).optional().default({}),
});

export const registrationResponseSchema = credentialResponseSchema.transform(
  (value) => value as unknown as RegistrationResponseJSON,
);
export const authenticationResponseSchema = credentialResponseSchema.transform(
  (value) => value as unknown as AuthenticationResponseJSON,
);

async function storeChallenge(
  c: Context,
  db: Database,
  values: { challenge: string; kind: ChallengeKind; userId?: string; displayName?: string },
) {
  const id = crypto.randomUUID();
  const now = Date.now();
  // 期限切れのチャレンジを掃除してから保存する
  await db.delete(authChallenges).where(lt(authChallenges.expiresAt, new Date(now)));
  await db.insert(authChallenges).values({
    id,
    challenge: values.challenge,
    kind: values.kind,
    userId: values.userId ?? null,
    displayName: values.displayName ?? null,
    expiresAt: new Date(now + CHALLENGE_TTL_MS),
  });
  setCookie(c, CHALLENGE_COOKIE, id, {
    path: "/api",
    httpOnly: true,
    secure: isSecureRequest(c),
    sameSite: "Strict",
    maxAge: CHALLENGE_TTL_MS / 1000,
  });
}

/** Cookie が指すチャレンジを 1 回だけ取り出す(取り出したら消す)。 */
async function consumeChallenge(c: Context, db: Database, kind: ChallengeKind) {
  const id = getCookie(c, CHALLENGE_COOKIE);
  deleteCookie(c, CHALLENGE_COOKIE, { path: "/api", secure: isSecureRequest(c) });
  if (!id) throw new ApiError(400, "操作の有効期限が切れました。もう一度やり直してください", "challenge_expired");

  const [row] = await db
    .delete(authChallenges)
    .where(and(eq(authChallenges.id, id), eq(authChallenges.kind, kind)))
    .returning();
  if (!row || row.expiresAt.getTime() <= Date.now()) {
    throw new ApiError(400, "操作の有効期限が切れました。もう一度やり直してください", "challenge_expired");
  }
  return row;
}

function parseTransports(value: string | null): AuthenticatorTransport[] | undefined {
  if (!value) return undefined;
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? (parsed.filter((item) => typeof item === "string") as AuthenticatorTransport[]) : undefined;
  } catch {
    return undefined;
  }
}

/** 新規登録(displayName あり)またはパスキー追加(既存ユーザー)の登録オプションを作る。 */
export async function startRegistration(
  c: Context,
  db: Database,
  target: { userId: string; userName: string; displayName?: string },
) {
  const { rpID } = relyingParty(c);
  const existing = target.displayName
    ? []
    : await db.select({ id: passkeys.id, transports: passkeys.transports }).from(passkeys).where(eq(passkeys.userId, target.userId));

  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID,
    userName: target.userName,
    userDisplayName: target.userName,
    userID: new TextEncoder().encode(target.userId),
    attestationType: "none",
    excludeCredentials: existing.map((row) => ({ id: row.id, transports: parseTransports(row.transports) })),
    authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
  });
  await storeChallenge(c, db, {
    challenge: options.challenge,
    kind: "registration",
    userId: target.userId,
    displayName: target.displayName,
  });
  return options;
}

/**
 * 登録レスポンスを検証する。新規登録なら challenge.displayName が入っている。
 * パスキー追加の場合、呼び出し側は challenge.userId が現在のユーザーと一致することを確かめる。
 */
export async function finishRegistration(c: Context, db: Database, response: RegistrationResponseJSON) {
  const challenge = await consumeChallenge(c, db, "registration");
  const { rpID, origin } = relyingParty(c);

  const verification = await verifyRegistrationResponse({
    response,
    expectedChallenge: challenge.challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    requireUserVerification: false,
  }).catch(() => ({ verified: false as const }));
  if (!verification.verified || !challenge.userId) {
    throw new ApiError(400, "パスキーを登録できませんでした", "registration_failed");
  }

  const info = verification.registrationInfo;
  const passkey = {
    id: info.credential.id,
    userId: challenge.userId,
    publicKey: isoBase64URL.fromBuffer(info.credential.publicKey),
    counter: info.credential.counter,
    transports: info.credential.transports ? JSON.stringify(info.credential.transports) : null,
    deviceType: info.credentialDeviceType,
    backedUp: info.credentialBackedUp,
  } as const;
  return { challenge, passkey };
}

export async function startAuthentication(c: Context, db: Database) {
  const { rpID } = relyingParty(c);
  // allowCredentials を空にして、端末に保存された(discoverable な)パスキーから選ばせる
  const options = await generateAuthenticationOptions({ rpID, userVerification: "preferred" });
  await storeChallenge(c, db, { challenge: options.challenge, kind: "authentication" });
  return options;
}

export async function finishAuthentication(c: Context, db: Database, response: AuthenticationResponseJSON) {
  const challenge = await consumeChallenge(c, db, "authentication");
  const { rpID, origin } = relyingParty(c);

  const [passkey] = await db.select().from(passkeys).where(eq(passkeys.id, response.id)).limit(1);
  if (!passkey) throw new ApiError(401, "このパスキーは登録されていません", "unknown_passkey");

  const verification = await verifyAuthenticationResponse({
    response,
    expectedChallenge: challenge.challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    credential: {
      id: passkey.id,
      publicKey: isoBase64URL.toBuffer(passkey.publicKey),
      counter: passkey.counter,
      transports: parseTransports(passkey.transports),
    },
    requireUserVerification: false,
  }).catch(() => null);
  if (!verification?.verified) throw new ApiError(401, "パスキーを確認できませんでした", "authentication_failed");

  await db
    .update(passkeys)
    .set({ counter: verification.authenticationInfo.newCounter, lastUsedAt: new Date() })
    .where(eq(passkeys.id, passkey.id));
  return { userId: passkey.userId };
}

/** User-Agent からパスキーの既定名を作る。 */
export function defaultPasskeyName(userAgent: string | undefined): string {
  const ua = userAgent ?? "";
  return /iPhone|iPad/.test(ua)
    ? "iPhone / iPad"
    : /Android/.test(ua)
      ? "Android"
      : /Mac OS X/.test(ua)
        ? "Mac"
        : /Windows/.test(ua)
          ? "Windows"
          : /Linux/.test(ua)
            ? "Linux"
            : "パスキー";
}

export function assertRegistrationCode(expected: string | undefined, actual: string | undefined) {
  if (!expected) return;
  const a = new TextEncoder().encode(expected);
  const b = new TextEncoder().encode(actual ?? "");
  // 長さが違っても比較時間をそろえる
  let diff = a.length ^ b.length;
  for (let index = 0; index < a.length; index++) diff |= a[index]! ^ (b[index] ?? 0);
  if (diff !== 0) throw new ApiError(403, "招待コードが正しくありません", "invalid_registration_code");
}
