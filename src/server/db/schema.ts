import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" }).notNull().default(sql`(cast(unixepoch('subsec') * 1000 as integer))`);

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  displayName: text("display_name").notNull(),
  createdAt: createdAt(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

/** WebAuthn の公開鍵クレデンシャル。1 ユーザーが複数のパスキーを持てる。 */
export const passkeys = sqliteTable(
  "passkeys",
  {
    /** credential ID(base64url) */
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    /** 公開鍵(base64url) */
    publicKey: text("public_key").notNull(),
    counter: integer("counter").notNull().default(0),
    /** JSON 配列(AuthenticatorTransportFuture[]) */
    transports: text("transports"),
    deviceType: text("device_type", { enum: ["singleDevice", "multiDevice"] }).notNull(),
    backedUp: integer("backed_up", { mode: "boolean" }).notNull(),
    name: text("name").notNull(),
    createdAt: createdAt(),
    lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
  },
  (table) => [index("passkeys_user_idx").on(table.userId)],
);

/** WebAuthn の登録・認証で発行したチャレンジ。1 回使えば消す。 */
export const authChallenges = sqliteTable("auth_challenges", {
  id: text("id").primaryKey(),
  challenge: text("challenge").notNull(),
  kind: text("kind", { enum: ["registration", "authentication"] }).notNull(),
  /** 登録時のユーザー ID(新規登録では未作成のユーザーの予定 ID) */
  userId: text("user_id"),
  /** 新規登録時の表示名。パスキー追加時は null */
  displayName: text("display_name"),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
});

export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    /** Cookie に入れるトークンの SHA-256(hex)。トークンそのものは保存しない */
    tokenHash: text("token_hash").notNull().unique(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [index("sessions_user_idx").on(table.userId)],
);

export const appTokens = sqliteTable(
  "app_tokens",
  {
    id: text("id").primaryKey(),
    /** Bearer トークンの SHA-256(hex)。平文トークンは保存しない。 */
    tokenHash: text("token_hash").notNull().unique(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    deviceName: text("device_name"),
    createdAt: createdAt(),
    lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("app_tokens_user_idx").on(table.userId),
    index("app_tokens_expires_idx").on(table.expiresAt),
  ],
);

/** 映画.com の作品情報(OGP)キャッシュ。 */
export const movies = sqliteTable("movies", {
  id: text("id").primaryKey(),
  url: text("url").notNull().unique(),
  title: text("title").notNull(),
  imageUrl: text("image_url"),
  description: text("description"),
  fetchedAt: integer("fetched_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: createdAt(),
});

export const checkins = sqliteTable(
  "checkins",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    movieId: text("movie_id").notNull().references(() => movies.id, { onDelete: "restrict" }),
    theaterName: text("theater_name").notNull(),
    rating: integer("rating"),
    review: text("review").notNull().default(""),
    /** 鑑賞日(JST の YYYY-MM-DD) */
    watchedOn: text("watched_on").notNull(),
    createdAt: createdAt(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("checkins_timeline_idx").on(table.createdAt, table.id),
    index("checkins_user_idx").on(table.userId, table.createdAt, table.id),
  ],
);

export const reactions = sqliteTable(
  "reactions",
  {
    id: text("id").primaryKey(),
    checkinId: text("checkin_id").notNull().references(() => checkins.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    emoji: text("emoji").notNull(),
    createdAt: createdAt(),
  },
  (table) => [uniqueIndex("reactions_unique_idx").on(table.checkinId, table.userId, table.emoji)],
);
