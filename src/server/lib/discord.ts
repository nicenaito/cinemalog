import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import type { AppDb } from "../types";
import { checkins, groups, movies, users } from "../db/schema";

type DiscordGuild = {
  id: string;
  name: string;
  icon: string | null;
  permissions: string;
};

const MANAGE_GUILD = 0x20n;

export async function fetchDiscordGuilds(accessToken: string): Promise<DiscordGuild[]> {
  const response = await fetch("https://discord.com/api/users/@me/guilds", {
    headers: { authorization: `Bearer ${accessToken}` }
  });
  if (response.status === 401) {
    // アクセストークン期限切れ。再ログインで新しいトークンを取得してもらう
    throw new HTTPException(401, { message: "Discordトークンの有効期限が切れています。再ログインしてください" });
  }
  if (response.status === 429) {
    throw new HTTPException(429, { message: "Discord APIのレート制限中です。しばらく待ってから再試行してください" });
  }
  if (!response.ok) {
    throw new HTTPException(502, { message: `Discordからギルド一覧を取得できませんでした (${response.status})` });
  }
  return response.json();
}

export function guildIconUrl(guild: DiscordGuild) {
  return guild.icon ? `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png` : null;
}

export function canManageGuild(guild: DiscordGuild) {
  return (BigInt(guild.permissions) & MANAGE_GUILD) === MANAGE_GUILD;
}

export async function sendCheckinEmbed(db: AppDb, appUrl: string, checkinId: string) {
  const row = await db
    .select({
      webhookUrl: groups.webhookUrl,
      groupName: groups.name,
      theaterName: checkins.theaterName,
      reviewText: checkins.reviewText,
      rating: checkins.rating,
      movieTitle: movies.title,
      movieUrl: movies.url,
      imageUrl: movies.imageUrl,
      userName: users.name
    })
    .from(checkins)
    .innerJoin(groups, eq(groups.id, checkins.groupId))
    .innerJoin(movies, eq(movies.id, checkins.movieId))
    .innerJoin(users, eq(users.id, checkins.userId))
    .where(eq(checkins.id, checkinId))
    .get();

  if (!row?.webhookUrl) return;

  const response = await fetch(row.webhookUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      username: "Cinemalog",
      embeds: [
        {
          title: row.movieTitle,
          url: row.movieUrl,
          description: row.reviewText.slice(0, 300) || "チェックインしました",
          color: 14826813,
          thumbnail: row.imageUrl ? { url: row.imageUrl } : undefined,
          fields: [
            { name: "映画館", value: row.theaterName, inline: true },
            { name: "評価", value: row.rating ? "★".repeat(row.rating) : "未評価", inline: true },
            { name: "投稿者", value: row.userName ?? "Unknown", inline: true },
            { name: "アプリ", value: `${appUrl}/checkins/${checkinId}` }
          ],
          footer: { text: row.groupName }
        }
      ]
    })
  });

  if (!response.ok) throw new Error(`Discord webhook failed: ${response.status}`);
}
