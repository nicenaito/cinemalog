import { applyD1Migrations, env } from "cloudflare:test";
import { beforeAll } from "vitest";

declare global {
  namespace Cloudflare {
    interface Env {
      ASSETS: Fetcher;
      DB: D1Database;
      AUTH_RATE_LIMITER?: RateLimit;
      WRITE_RATE_LIMITER?: RateLimit;
      REGISTRATION_CODE?: string;
      REGISTRATION_OPEN?: string;
      MOVIE_CACHE_TTL_SECONDS?: string;
      WEBAUTHN_RP_ID?: string;
      IOS_APP_IDS?: string;
      ANDROID_PACKAGE_NAME?: string;
      ANDROID_CERT_SHA256?: string;
      TEST_MIGRATIONS: import("cloudflare:test").D1Migration[];
    }
  }
}

beforeAll(async () => {
  if (!env.TEST_MIGRATIONS?.length) throw new Error("Missing 'TEST_MIGRATIONS' binding in test environment");
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
});
