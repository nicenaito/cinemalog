import { and, desc, eq, inArray, lt, or, sql, type SQL } from "drizzle-orm";
import type { z } from "zod";
import type { checkinInputSchema, checkinUpdateSchema } from "../../shared/schemas";
import type { Checkin, ReactionSummary } from "../../shared/types";
import type { Database } from "../db";
import { checkins, movies, reactions, users } from "../db/schema";
import { encodeCursor, type Cursor } from "../lib/cursor";
import { jstDateString } from "../lib/date";
import { badRequest, forbidden, notFound } from "../lib/http";
import { getOrFetchMovie } from "../lib/ogp";

const checkinFields = {
  id: checkins.id,
  theaterName: checkins.theaterName,
  rating: checkins.rating,
  review: checkins.review,
  watchedOn: checkins.watchedOn,
  createdAt: checkins.createdAt,
  updatedAt: checkins.updatedAt,
  userId: users.id,
  userDisplayName: users.displayName,
  movieId: movies.id,
  movieUrl: movies.url,
  movieTitle: movies.title,
  movieImageUrl: movies.imageUrl,
  movieDescription: movies.description,
};

type CheckinRow = {
  id: string;
  theaterName: string;
  rating: number | null;
  review: string;
  watchedOn: string;
  createdAt: Date;
  updatedAt: Date;
  userId: string;
  userDisplayName: string;
  movieId: string;
  movieUrl: string;
  movieTitle: string;
  movieImageUrl: string | null;
  movieDescription: string | null;
};

/** ページ内のチェックイン分のリアクションを 1 クエリで集計する(N+1 回避)。 */
export async function summarizeReactions(
  db: Database,
  checkinIds: string[],
  viewerId: string,
): Promise<Map<string, ReactionSummary[]>> {
  const result = new Map<string, ReactionSummary[]>();
  if (checkinIds.length === 0) return result;

  const rows = await db
    .select({
      checkinId: reactions.checkinId,
      emoji: reactions.emoji,
      count: sql<number>`count(*)`,
      mine: sql<number>`max(${reactions.userId} = ${viewerId})`,
      firstAt: sql<number>`min(${reactions.createdAt})`,
    })
    .from(reactions)
    .where(inArray(reactions.checkinId, checkinIds))
    .groupBy(reactions.checkinId, reactions.emoji)
    .orderBy(sql`min(${reactions.createdAt})`);

  for (const row of rows) {
    const list = result.get(row.checkinId) ?? [];
    list.push({ emoji: row.emoji, count: Number(row.count), mine: Number(row.mine) === 1 });
    result.set(row.checkinId, list);
  }
  return result;
}

function toCheckin(row: CheckinRow, reactionSummary: ReactionSummary[]): Checkin {
  return {
    id: row.id,
    user: { id: row.userId, displayName: row.userDisplayName },
    movie: {
      id: row.movieId,
      url: row.movieUrl,
      title: row.movieTitle,
      imageUrl: row.movieImageUrl,
      description: row.movieDescription,
    },
    theaterName: row.theaterName,
    rating: row.rating,
    review: row.review,
    watchedOn: row.watchedOn,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    reactions: reactionSummary,
  };
}

/** 新しい順のタイムライン。userId を渡すとその人のチェックインだけにする。 */
export async function listCheckins(
  db: Database,
  options: { viewerId: string; cursor: Cursor | null; limit: number; userId?: string },
) {
  const conditions: SQL[] = [];
  if (options.userId) conditions.push(eq(checkins.userId, options.userId));
  if (options.cursor) {
    const createdAt = new Date(options.cursor.createdAt);
    conditions.push(
      or(lt(checkins.createdAt, createdAt), and(eq(checkins.createdAt, createdAt), lt(checkins.id, options.cursor.id)))!,
    );
  }

  const rows = await db
    .select(checkinFields)
    .from(checkins)
    .innerJoin(users, eq(checkins.userId, users.id))
    .innerJoin(movies, eq(checkins.movieId, movies.id))
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(checkins.createdAt), desc(checkins.id))
    .limit(options.limit + 1);

  const page = rows.slice(0, options.limit);
  const reactionMap = await summarizeReactions(db, page.map((row) => row.id), options.viewerId);
  const last = page.at(-1);
  return {
    items: page.map((row) => toCheckin(row, reactionMap.get(row.id) ?? [])),
    nextCursor: rows.length > options.limit && last ? encodeCursor(last) : null,
  };
}

export async function getCheckin(db: Database, id: string, viewerId: string): Promise<Checkin | null> {
  const [row] = await db
    .select(checkinFields)
    .from(checkins)
    .innerJoin(users, eq(checkins.userId, users.id))
    .innerJoin(movies, eq(checkins.movieId, movies.id))
    .where(eq(checkins.id, id))
    .limit(1);
  if (!row) return null;
  const reactionMap = await summarizeReactions(db, [row.id], viewerId);
  return toCheckin(row, reactionMap.get(row.id) ?? []);
}

/** 鑑賞日は 1900-01-01 から今日(JST)まで。 */
function assertWatchedOn(watchedOn: string) {
  if (watchedOn < "1900-01-01" || watchedOn > jstDateString(new Date())) {
    throw badRequest("鑑賞日は今日以前の日付を指定してください");
  }
}

export async function createCheckin(
  db: Database,
  { userId, input, movieCacheTtlSeconds }: {
    userId: string;
    input: z.output<typeof checkinInputSchema>;
    movieCacheTtlSeconds?: string;
  },
) {
  assertWatchedOn(input.watchedOn);
  const movie = await getOrFetchMovie(db, input.movieUrl, movieCacheTtlSeconds);
  const id = crypto.randomUUID();
  const now = new Date();
  await db.insert(checkins).values({
    id,
    userId,
    movieId: movie.id,
    theaterName: input.theaterName,
    rating: input.rating,
    review: input.review,
    watchedOn: input.watchedOn,
    createdAt: now,
    updatedAt: now,
  });
  console.log(JSON.stringify({ event: "checkin_created", checkinId: id, userId }));
  return getCheckin(db, id, userId);
}

type CheckinOwner = { userId: string; checkinId: string };

async function assertOwner(db: Database, checkinId: string, userId: string) {
  const [row] = await db.select({ userId: checkins.userId }).from(checkins).where(eq(checkins.id, checkinId)).limit(1);
  if (!row) throw notFound("チェックインが見つかりません");
  if (row.userId !== userId) throw forbidden("自分のチェックインだけ変更できます");
}

export async function updateCheckin(
  db: Database,
  { userId, checkinId, input }: CheckinOwner & { input: z.output<typeof checkinUpdateSchema> },
) {
  assertWatchedOn(input.watchedOn);
  await assertOwner(db, checkinId, userId);
  await db
    .update(checkins)
    .set({ ...input, updatedAt: new Date() })
    .where(and(eq(checkins.id, checkinId), eq(checkins.userId, userId)));
  return getCheckin(db, checkinId, userId);
}

export async function deleteCheckin(db: Database, { userId, checkinId }: CheckinOwner) {
  await assertOwner(db, checkinId, userId);
  await db.delete(checkins).where(and(eq(checkins.id, checkinId), eq(checkins.userId, userId)));
}

async function assertCheckinExists(db: Database, checkinId: string) {
  const [row] = await db.select({ id: checkins.id }).from(checkins).where(eq(checkins.id, checkinId)).limit(1);
  if (!row) throw notFound("チェックインが見つかりません");
}

async function reactionResponse(db: Database, checkinId: string, viewerId: string) {
  const map = await summarizeReactions(db, [checkinId], viewerId);
  return { reactions: map.get(checkinId) ?? [] };
}

type CheckinReaction = CheckinOwner & { emoji: string };

export async function addReaction(db: Database, { userId, checkinId, emoji }: CheckinReaction) {
  await assertCheckinExists(db, checkinId);
  await db.insert(reactions).values({ id: crypto.randomUUID(), checkinId, userId, emoji }).onConflictDoNothing();
  return reactionResponse(db, checkinId, userId);
}

export async function removeReaction(db: Database, { userId, checkinId, emoji }: CheckinReaction) {
  await assertCheckinExists(db, checkinId);
  await db
    .delete(reactions)
    .where(and(eq(reactions.checkinId, checkinId), eq(reactions.userId, userId), eq(reactions.emoji, emoji)));
  return reactionResponse(db, checkinId, userId);
}
