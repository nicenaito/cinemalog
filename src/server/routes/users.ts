import { count, eq } from "drizzle-orm";
import { Hono } from "hono";
import type { UserProfile } from "../../shared/types";
import { createDb } from "../db";
import { checkins, users } from "../db/schema";
import type { Env } from "../env";
import { notFound } from "../lib/http";

export const userRoutes = new Hono<Env>();

userRoutes.get("/users/:id", async (c) => {
  const db = createDb(c.env.DB);
  const id = c.req.param("id");
  const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!user) throw notFound("ユーザーが見つかりません");
  const [{ total }] = await db.select({ total: count() }).from(checkins).where(eq(checkins.userId, id));
  const profile: UserProfile = {
    id: user.id,
    displayName: user.displayName,
    createdAt: user.createdAt.toISOString(),
    checkinCount: total,
  };
  return c.json(profile);
});
