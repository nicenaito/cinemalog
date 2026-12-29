import type { AuthUser } from "./middleware/require-user";

export type Bindings = {
  DB: D1Database;
  AUTH_RATE_LIMITER?: RateLimit;
  WRITE_RATE_LIMITER?: RateLimit;
  /** 設定されていれば新規登録にこの招待コードを要求する */
  REGISTRATION_CODE?: string;
  MOVIE_CACHE_TTL_SECONDS?: string;
  WEBAUTHN_RP_ID?: string;
  IOS_APP_IDS?: string;
  ANDROID_PACKAGE_NAME?: string;
  ANDROID_CERT_SHA256?: string;
};

export type Env = {
  Bindings: Bindings;
  Variables: { user: AuthUser; appToken: string };
};
