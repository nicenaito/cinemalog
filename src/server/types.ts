import type { DrizzleD1Database } from "drizzle-orm/d1";
import type * as schema from "./db/schema";

export type AppDb = DrizzleD1Database<typeof schema>;

export type SessionUser = {
  id: string;
  name?: string | null;
  image?: string | null;
};
