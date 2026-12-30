import type { AuthUser } from "./middleware/require-user";

export type Bindings = {
  ASSETS: Fetcher;
  DB: D1Database;
  AUTH_RATE_LIMITER?: RateLimit;
  WRITE_RATE_LIMITER?: RateLimit;
  /** 設定されていれば新規登録にこの招待コードを要求する */
  REGISTRATION_CODE?: string;
  /** 招待コードが未設定のとき、文字列 true で新規登録を開放する */
  REGISTRATION_OPEN?: string;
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
