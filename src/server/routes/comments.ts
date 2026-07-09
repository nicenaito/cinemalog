import { asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { createCommentSchema } from "../../../shared/schemas";
import { comments, users } from "../db/schema";
import type { Env } from "../env";
import { assertCheckinAccess } from "../lib/authz";
import { parseJson } from "../lib/http";
import { enforceRateLimit } from "../lib/ratelimit";
import type { AppDb } from "../types";

type Variables = { userId: string; db: AppDb };

export const commentsRoute = new Hono<{ Bindings: Env; Variables: Variables }>()
  .get("/:checkinId", async (c) => {
    const db = c.get("db");
    const userId = c.get("userId");
    const checkinId = c.req.param("checkinId");
    await assertCheckinAccess(db, userId, checkinId);
    const rows = await db
      .select({ id: comments.id, body: comments.body, createdAt: comments.createdAt, userId: comments.userId, userName: users.name, userImage: users.image })
      .from(comments)
      .innerJoin(users, eq(users.id, comments.userId))
      .where(eq(comments.checkinId, checkinId))
      .orderBy(asc(comments.createdAt))
      .limit(200)
      .all();
    return c.json({ comments: rows });
  })
  .post("/:checkinId", async (c) => {
    const db = c.get("db");
    const userId = c.get("userId");
    const checkinId = c.req.param("checkinId");
    await enforceRateLimit(c.env.RATE_LIMITER, "comment", userId);
    await assertCheckinAccess(db, userId, checkinId);
    const input = await parseJson(c.req.raw, createCommentSchema);
    const id = crypto.randomUUID();
    await db.insert(comments).values({ id, checkinId, userId, body: input.body });
    return c.json({ id }, 201);
  });
