/** API のレスポンス型。サーバーが返し、クライアントが読む。日時は ISO 8601 文字列。 */

export type UserSummary = {
  id: string;
  displayName: string;
};

export type Me = UserSummary & {
  createdAt: string;
};

export type Movie = {
  id: string;
  url: string;
  title: string;
  imageUrl: string | null;
  description: string | null;
};

export type ReactionSummary = {
  emoji: string;
  count: number;
  /** 自分がこの絵文字でリアクションしているか */
  mine: boolean;
};

export type Checkin = {
  id: string;
  user: UserSummary;
  movie: Movie;
  theaterName: string;
  rating: number | null;
  review: string;
  watchedOn: string;
  createdAt: string;
  updatedAt: string;
  reactions: ReactionSummary[];
};

export type CheckinPage = {
  items: Checkin[];
  nextCursor: string | null;
};

export type UserProfile = UserSummary & {
  createdAt: string;
  checkinCount: number;
};

export type Passkey = {
  id: string;
  name: string;
  deviceType: "singleDevice" | "multiDevice";
  backedUp: boolean;
  createdAt: string;
  lastUsedAt: string | null;
};

export type ApiErrorBody = {
  error: string;
  code: string;
};
