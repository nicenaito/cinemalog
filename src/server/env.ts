export type Env = {
  DB: D1Database;
  ASSETS: Fetcher;
  NOTIFICATION_QUEUE: Queue<NotificationMessage>;
  // Cloudflare Rate Limiting binding（無料）。未設定環境（テスト等）では undefined。
  RATE_LIMITER?: RateLimit;
  APP_URL: string;
  MOVIE_CACHE_TTL_SECONDS: string;
  DISCORD_CLIENT_ID: string;
  DISCORD_CLIENT_SECRET: string;
  BETTER_AUTH_SECRET: string;
};

export type NotificationMessage = {
  outboxId: string;
  checkinId: string;
  groupId: string;
};
