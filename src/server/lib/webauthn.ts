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
import { z } from "zod";
import type { Database } from "../db";
import { authChallenges, passkeys } from "../db/schema";
import type { Bindings } from "../env";
import { ApiError } from "./http";

const RP_NAME = "シネハコ";
export const CHALLENGE_TTL_MS = 5 * 60 * 1000;

type ChallengeKind = "registration" | "authentication";

export type RelyingParty = { rpID: string; origins: string | string[] };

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
  return id;
}

/** チャレンジを 1 回だけ取り出す(取り出したら消す)。 */
async function consumeChallenge(db: Database, id: string, kind: ChallengeKind) {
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
  db: Database,
  { rpID }: Pick<RelyingParty, "rpID">,
  target: { userId: string; userName: string; displayName?: string },
) {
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
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
  });
  const challengeId = await storeChallenge(db, {
    challenge: options.challenge,
    kind: "registration",
    userId: target.userId,
    displayName: target.displayName,
  });
  return { options, challengeId };
}

/**
 * 登録レスポンスを検証する。新規登録なら challenge.displayName が入っている。
 * パスキー追加の場合、呼び出し側は challenge.userId が現在のユーザーと一致することを確かめる。
 */
export async function finishRegistration(
  db: Database,
  { rpID, origins }: RelyingParty,
  challengeId: string,
  response: RegistrationResponseJSON,
) {
  const challenge = await consumeChallenge(db, challengeId, "registration");

  const verification = await verifyRegistrationResponse({
    response,
    expectedChallenge: challenge.challenge,
    expectedOrigin: origins,
    expectedRPID: rpID,
    requireUserVerification: true,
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

export async function startAuthentication(db: Database, { rpID }: Pick<RelyingParty, "rpID">) {
  // allowCredentials を空にして、端末に保存された(discoverable な)パスキーから選ばせる
  const options = await generateAuthenticationOptions({ rpID, userVerification: "preferred" });
  const challengeId = await storeChallenge(db, { challenge: options.challenge, kind: "authentication" });
  return { options, challengeId };
}

export async function finishAuthentication(
  db: Database,
  { rpID, origins }: RelyingParty,
  challengeId: string,
  response: AuthenticationResponseJSON,
) {
  const challenge = await consumeChallenge(db, challengeId, "authentication");

  const [passkey] = await db.select().from(passkeys).where(eq(passkeys.id, response.id)).limit(1);
  if (!passkey) throw new ApiError(401, "このパスキーは登録されていません", "unknown_passkey");

  const verification = await verifyAuthenticationResponse({
    response,
    expectedChallenge: challenge.challenge,
    expectedOrigin: origins,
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
  if (!verification.authenticationInfo.userVerified) {
    console.info(JSON.stringify({ event: "passkey_login_without_uv", userId: passkey.userId }));
  }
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

type RegistrationBindings = Pick<Bindings, "REGISTRATION_CODE" | "REGISTRATION_OPEN">;

export function registrationCodeRequired(env: RegistrationBindings): boolean {
  return Boolean(env.REGISTRATION_CODE) || env.REGISTRATION_OPEN !== "true";
}

export function assertRegistrationCode(env: RegistrationBindings, actual: string | undefined) {
  const expected = env.REGISTRATION_CODE;
  if (!expected) {
    if (registrationCodeRequired(env)) {
      throw new ApiError(403, "現在、新規登録を受け付けていません", "invalid_registration_code");
    }
    return;
  }
  const a = new TextEncoder().encode(expected);
  const b = new TextEncoder().encode(actual ?? "");
  // 長さが違っても比較時間をそろえる
  let diff = a.length ^ b.length;
  for (let index = 0; index < a.length; index++) diff |= a[index]! ^ (b[index] ?? 0);
  if (diff !== 0) throw new ApiError(403, "招待コードが正しくありません", "invalid_registration_code");
}
