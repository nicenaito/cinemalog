import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type * as schema from "./db/schema";
import type { Env } from "./env";

export function createAuth(env: Env, db: DrizzleD1Database<typeof schema>) {
  return betterAuth({
    baseURL: env.APP_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, { provider: "sqlite" }),
    socialProviders: {
      discord: {
        clientId: env.DISCORD_CLIENT_ID,
        clientSecret: env.DISCORD_CLIENT_SECRET,
        scope: ["identify", "guilds"]
      }
    },
    user: {
      additionalFields: {
        discordId: { type: "string", required: false },
        username: { type: "string", required: false },
        avatarUrl: { type: "string", required: false }
      }
    },
    advanced: {
      database: {
        generateId: () => crypto.randomUUID()
      }
    }
  });
}
