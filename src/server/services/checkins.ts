import { and, desc, eq, inArray, lt, or, sql, type SQL } from "drizzle-orm";
import type { Checkin, ReactionSummary } from "../../shared/types";
import type { Database } from "../db";
import { checkins, movies, reactions, users } from "../db/schema";
import { encodeCursor, type Cursor } from "../lib/cursor";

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
