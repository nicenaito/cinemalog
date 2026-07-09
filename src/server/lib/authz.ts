import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import type { AppDb } from "../types";
import { checkins, groups, userGroups } from "../db/schema";

export async function assertGroupMember(db: AppDb, userId: string, groupId: string) {
  const membership = await db
    .select({ groupId: userGroups.groupId, isActive: groups.isActive })
    .from(userGroups)
    .innerJoin(groups, eq(groups.id, userGroups.groupId))
    .where(and(eq(userGroups.userId, userId), eq(userGroups.groupId, groupId)))
    .get();

  if (!membership) throw new HTTPException(403, { message: "Group access denied" });
  if (!membership.isActive) throw new HTTPException(403, { message: "Group is not active" });
  return membership;
}

export async function assertGroupManager(db: AppDb, userId: string, groupId: string) {
  const membership = await db
    .select({ canManage: userGroups.canManage })
    .from(userGroups)
    .where(and(eq(userGroups.userId, userId), eq(userGroups.groupId, groupId)))
    .get();

  if (!membership?.canManage) throw new HTTPException(403, { message: "Group management denied" });
}

// チェックイン配下リソース（コメント・リアクション）の共通認可:
// チェックインの存在確認と、その所属グループのメンバーであることを検証する
export async function assertCheckinAccess(db: AppDb, userId: string, checkinId: string) {
  const checkin = await db.select({ groupId: checkins.groupId }).from(checkins).where(eq(checkins.id, checkinId)).get();
  if (!checkin) throw new HTTPException(404, { message: "Not found" });
  await assertGroupMember(db, userId, checkin.groupId);
  return checkin;
}
