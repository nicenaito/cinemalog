import { Hono } from "hono";
import { createAuth } from "./auth";
import { createDb } from "./db/client";
import type { Env } from "./env";
import { jsonError } from "./lib/http";
import { checkinsRoute } from "./routes/checkins";
import { commentsRoute } from "./routes/comments";
import { groupsRoute } from "./routes/groups";
import { moviesRoute } from "./routes/movies";
import { reactionsRoute } from "./routes/reactions";
import type { AppDb, SessionUser } from "./types";

type Variables = {
  userId: string;
  user: SessionUser;
  db: AppDb;
};

// SPAと同一オリジンで配信するためCORSは不要。credentials付きの
// オリジン反射は攻撃面になるため設定しない。

export function createApi() {
  const app = new Hono<{ Bindings: Env; Variables: Variables }>().basePath("/api");

  app.use("*", async (c, next) => {
    c.set("db", createDb(c.env.DB));
    await next();
  });

  app.on(["GET", "POST"], "/auth/*", async (c) => {
    const auth = createAuth(c.env, c.get("db"));
    return auth.handler(c.req.raw);
  });

  app.use("*", async (c, next) => {
    if (c.req.path.startsWith("/api/auth/")) return next();
    const auth = createAuth(c.env, c.get("db"));
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session?.user?.id) return c.json({ error: "Unauthorized" }, 401);
    c.set("userId", session.user.id);
    c.set("user", {
      id: session.user.id,
      name: session.user.name,
      image: session.user.image ?? null
    });
    await next();
  });

  app.get("/me", (c) => c.json({ user: c.get("user") }));

  app.route("/groups", groupsRoute);
  app.route("/movies", moviesRoute);
  app.route("/checkins", checkinsRoute);
  app.route("/comments", commentsRoute);
  app.route("/reactions", reactionsRoute);

  app.onError((error, c) => {
    const { status, body } = jsonError(error, c.req.method, c.req.path);
    return c.json(body, status as 500);
  });

  return app;
}
