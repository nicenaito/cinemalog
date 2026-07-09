import { relations, sql } from "drizzle-orm";
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch('subsec') * 1000)`),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch('subsec') * 1000)`)
};

export const users = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email"),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  discordId: text("discord_id").unique(),
  username: text("username"),
  avatarUrl: text("avatar_url"),
  createdAt: timestamps.createdAt,
  updatedAt: timestamps.updatedAt
});

export const sessions = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamps.createdAt,
    updatedAt: timestamps.updatedAt,
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" })
  },
  (table) => ({ userIdx: index("session_user_idx").on(table.userId) })
);

export const accounts = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamps.createdAt,
    updatedAt: timestamps.updatedAt
  },
  (table) => ({
    providerIdx: uniqueIndex("account_provider_account_idx").on(table.providerId, table.accountId),
    userIdx: index("account_user_idx").on(table.userId)
  })
);

export const verifications = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: timestamps.createdAt,
  updatedAt: timestamps.updatedAt
});

export const groups = sqliteTable(
  "groups",
  {
    id: text("id").primaryKey(),
    discordGuildId: text("discord_guild_id").notNull().unique(),
    name: text("name").notNull(),
    iconUrl: text("icon_url"),
    webhookUrl: text("webhook_url"),
    notifyChannelId: text("notify_channel_id"),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(false),
    createdAt: timestamps.createdAt,
    updatedAt: timestamps.updatedAt
  },
  (table) => ({ activeIdx: index("groups_active_idx").on(table.isActive) })
);

export const userGroups = sqliteTable(
  "user_group",
  {
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    groupId: text("group_id").notNull().references(() => groups.id, { onDelete: "cascade" }),
    canManage: integer("can_manage", { mode: "boolean" }).notNull().default(false),
    createdAt: timestamps.createdAt
  },
  (table) => ({ pk: primaryKey({ columns: [table.userId, table.groupId] }) })
);

export const movies = sqliteTable("movie", {
  id: text("id").primaryKey(),
  url: text("url").notNull().unique(),
  title: text("title").notNull(),
  imageUrl: text("image_url"),
  description: text("description"),
  source: text("source").notNull().default("eiga.com"),
  fetchedAt: integer("fetched_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: timestamps.createdAt
});

export const checkins = sqliteTable(
  "checkin",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    groupId: text("group_id").notNull().references(() => groups.id, { onDelete: "cascade" }),
    theaterName: text("theater_name").notNull(),
    movieId: text("movie_id").notNull().references(() => movies.id, { onDelete: "restrict" }),
    rating: integer("rating"),
    reviewText: text("review_text").notNull().default(""),
    watchedAt: integer("watched_at", { mode: "timestamp_ms" }),
    createdAt: timestamps.createdAt,
    updatedAt: timestamps.updatedAt
  },
  (table) => ({
    groupCreatedIdx: index("checkin_group_created_idx").on(table.groupId, table.createdAt),
    userIdx: index("checkin_user_idx").on(table.userId)
  })
);

export const comments = sqliteTable(
  "comment",
  {
    id: text("id").primaryKey(),
    checkinId: text("checkin_id").notNull().references(() => checkins.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: timestamps.createdAt
  },
  (table) => ({ checkinIdx: index("comment_checkin_idx").on(table.checkinId) })
);

export const reactions = sqliteTable(
  "reaction",
  {
    id: text("id").primaryKey(),
    checkinId: text("checkin_id").notNull().references(() => checkins.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    emoji: text("emoji").notNull(),
    createdAt: timestamps.createdAt
  },
  (table) => ({
    uniqueReaction: uniqueIndex("reaction_unique_idx").on(table.checkinId, table.userId, table.emoji),
    checkinIdx: index("reaction_checkin_idx").on(table.checkinId)
  })
);

export const notificationOutbox = sqliteTable(
  "notification_outbox",
  {
    id: text("id").primaryKey(),
    checkinId: text("checkin_id").notNull().references(() => checkins.id, { onDelete: "cascade" }),
    groupId: text("group_id").notNull().references(() => groups.id, { onDelete: "cascade" }),
    status: text("status", { enum: ["pending", "sent", "failed"] }).notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    createdAt: timestamps.createdAt,
    sentAt: integer("sent_at", { mode: "timestamp_ms" })
  },
  (table) => ({
    statusIdx: index("notification_status_idx").on(table.status),
    checkinIdx: index("notification_checkin_idx").on(table.checkinId)
  })
);

export const groupsRelations = relations(groups, ({ many }) => ({
  userGroups: many(userGroups),
  checkins: many(checkins)
}));
