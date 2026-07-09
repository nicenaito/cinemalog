import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { accounts, groups, userGroups } from "../db/schema";
import type { Env } from "../env";
import { assertGroupManager } from "../lib/authz";
import { canManageGuild, fetchDiscordGuilds, guildIconUrl } from "../lib/discord";
import { parseJson } from "../lib/http";
import { enforceRateLimit } from "../lib/ratelimit";
import { updateGroupSchema } from "../../../shared/schemas";
import type { AppDb } from "../types";

type Variables = { userId: string; db: AppDb };

export const groupsRoute = new Hono<{ Bindings: Env; Variables: Variables }>()
  .get("/", async (c) => {
    const db = c.get("db");
    const userId = c.get("userId");
    const rows = await db
      .select({
        id: groups.id,
        name: groups.name,
        iconUrl: groups.iconUrl,
        isActive: groups.isActive,
        notifyChannelId: groups.notifyChannelId,
        // webhook URL自体は機密のため返さず、設定済みかどうかだけを返す
        hasWebhook: sql<number>`${isNotNull(groups.webhookUrl)}`.mapWith(Boolean),
        canManage: userGroups.canManage
      })
      .from(userGroups)
      .innerJoin(groups, eq(groups.id, userGroups.groupId))
      .where(eq(userGroups.userId, userId))
      .all();
    return c.json({ groups: rows });
  })
  .post("/sync", async (c) => {
    const db = c.get("db");
    const userId = c.get("userId");
    await enforceRateLimit(c.env.RATE_LIMITER, "sync", userId);
    const account = await db
      .select({ accessToken: accounts.accessToken })
      .from(accounts)
      .where(and(eq(accounts.userId, userId), eq(accounts.providerId, "discord")))
      .get();

    if (!account?.accessToken) return c.json({ error: "Discord token not found" }, 400);

    const guilds = await fetchDiscordGuilds(account.accessToken);
    const activeGuildIds = guilds.map((guild) => guild.id);

    for (const guild of guilds) {
      const group = await db
        .insert(groups)
        .values({
          id: crypto.randomUUID(),
          discordGuildId: guild.id,
          name: guild.name,
          iconUrl: guildIconUrl(guild)
        })
        .onConflictDoUpdate({
          target: groups.discordGuildId,
          set: { name: guild.name, iconUrl: guildIconUrl(guild), updatedAt: new Date() }
        })
        .returning({ id: groups.id })
        .get();

      await db.insert(userGroups).values({
        userId,
        groupId: group.id,
        canManage: canManageGuild(guild)
      }).onConflictDoUpdate({
        target: [userGroups.userId, userGroups.groupId],
        set: { canManage: canManageGuild(guild) }
      });
    }

    if (activeGuildIds.length > 0) {
      const current = await db
        .select({ groupId: userGroups.groupId, discordGuildId: groups.discordGuildId })
        .from(userGroups)
        .innerJoin(groups, eq(groups.id, userGroups.groupId))
        .where(eq(userGroups.userId, userId))
        .all();
      const activeSet = new Set(activeGuildIds);
      const stale = current.filter((row) => !activeSet.has(row.discordGuildId)).map((row) => row.groupId);
      if (stale.length > 0) {
        await db.delete(userGroups).where(and(eq(userGroups.userId, userId), inArray(userGroups.groupId, stale)));
      }
    }

    return c.json({ synced: guilds.length });
  })
  .patch("/:groupId", async (c) => {
    const db = c.get("db");
    const userId = c.get("userId");
    const groupId = c.req.param("groupId");
    await assertGroupManager(db, userId, groupId);
    const input = await parseJson(c.req.raw, updateGroupSchema);
    const isActive = Boolean(input.webhookUrl && input.notifyChannelId);
    await db.update(groups).set({
      webhookUrl: input.webhookUrl,
      notifyChannelId: input.notifyChannelId,
      isActive,
      updatedAt: new Date()
    }).where(eq(groups.id, groupId));
    return c.json({ ok: true, isActive });
  });
