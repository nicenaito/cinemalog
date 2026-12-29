import { and, eq, sql } from "drizzle-orm";
import type { Me, Passkey } from "../../shared/types";
import type { Database } from "../db";
import { authChallenges, passkeys, users } from "../db/schema";
import type { AuthUser } from "../middleware/require-user";
import { ApiError, notFound } from "../lib/http";
import type { VerifiedPasskey } from "./auth";

export function toMe({ id, displayName, createdAt }: AuthUser): Me {
  return { id, displayName, createdAt: createdAt.toISOString() };
}

export async function updateDisplayName(db: Database, user: AuthUser, displayName: string): Promise<Me> {
  await db.update(users).set({ displayName, updatedAt: new Date() }).where(eq(users.id, user.id));
  return toMe({ ...user, displayName });
}

export async function deleteAccount(db: Database, userId: string): Promise<void> {
  await db.batch([
    db.delete(authChallenges).where(eq(authChallenges.userId, userId)),
    db.delete(users).where(eq(users.id, userId)),
  ]);
  console.log(JSON.stringify({ event: "account_deleted", userId }));
}

const passkeyFields = {
  id: passkeys.id,
  name: passkeys.name,
  deviceType: passkeys.deviceType,
  backedUp: passkeys.backedUp,
  createdAt: passkeys.createdAt,
  lastUsedAt: passkeys.lastUsedAt,
};

function toPasskey(row: Pick<typeof passkeys.$inferSelect, keyof typeof passkeyFields>): Passkey {
  return {
    ...row,
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  };
}

export async function listPasskeys(db: Database, userId: string): Promise<Passkey[]> {
  const rows = await db.select(passkeyFields).from(passkeys).where(eq(passkeys.userId, userId)).orderBy(passkeys.createdAt);
  return rows.map(toPasskey);
}

export async function addPasskey(db: Database, passkey: VerifiedPasskey, name: string): Promise<Passkey> {
  const [inserted] = await db.insert(passkeys).values({ ...passkey, name }).returning(passkeyFields);
  return toPasskey(inserted);
}

export async function renamePasskey(db: Database, userId: string, passkeyId: string, name: string) {
  const [updated] = await db
    .update(passkeys)
    .set({ name })
    .where(and(eq(passkeys.id, passkeyId), eq(passkeys.userId, userId)))
    .returning({ id: passkeys.id });
  if (!updated) throw notFound("パスキーが見つかりません");
}

export async function deletePasskey(db: Database, userId: string, passkeyId: string) {
  const owned = and(eq(passkeys.id, passkeyId), eq(passkeys.userId, userId));
  // 「最後の 1 つは消さない」を 1 文で判定し、同時削除で 0 個になるのを防ぐ
  const [deleted] = await db
    .delete(passkeys)
    .where(and(owned, sql`(select count(*) from ${passkeys} where ${passkeys.userId} = ${userId}) > 1`))
    .returning({ id: passkeys.id });
  if (deleted) return;

  const [exists] = await db.select({ id: passkeys.id }).from(passkeys).where(owned).limit(1);
  if (!exists) throw notFound("パスキーが見つかりません");
  throw new ApiError(409, "最後のパスキーは削除できません", "last_passkey");
}
