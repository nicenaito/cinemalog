import type { CreateCheckinInput, UpdateGroupInput } from "../../shared/schemas";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "content-type": "application/json",
      ...init?.headers
    }
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: "Request failed" }));
    const message = typeof body === "object" && body !== null && "error" in body ? String(body.error) : "Request failed";
    throw new Error(message);
  }
  return response.json();
}

export type Group = {
  id: string;
  name: string;
  iconUrl: string | null;
  isActive: boolean;
  notifyChannelId: string | null;
  hasWebhook: boolean;
  canManage: boolean;
};

export type ReactionSummary = {
  emoji: string;
  count: number;
  mine: boolean;
};

export type Checkin = {
  id: string;
  theaterName: string;
  rating: number | null;
  reviewText: string;
  watchedAt: string | null;
  createdAt: string;
  userId: string;
  userName: string | null;
  userImage: string | null;
  movie: {
    id: string;
    title: string;
    url: string;
    imageUrl: string | null;
    description: string | null;
  };
  commentCount: number;
  reactions: ReactionSummary[];
};

export type Comment = {
  id: string;
  body: string;
  createdAt: string;
  userId: string;
  userName: string | null;
  userImage: string | null;
};

export function getMe() {
  return request<{ user: { id: string; name?: string; image?: string } | null }>("/me");
}

export function getGroups() {
  return request<{ groups: Group[] }>("/groups");
}

export function syncGroups() {
  return request<{ synced: number }>("/groups/sync", { method: "POST", body: "{}" });
}

export function updateGroup(groupId: string, input: UpdateGroupInput) {
  return request<{ ok: true; isActive: boolean }>(`/groups/${encodeURIComponent(groupId)}`, {
    method: "PATCH",
    body: JSON.stringify(input)
  });
}

export function previewMovie(url: string) {
  return request<{ movie: { id: string; title: string; imageUrl: string | null; description: string | null } }>("/movies/preview", {
    method: "POST",
    body: JSON.stringify({ url })
  });
}

export function getCheckins(groupId: string, cursor?: string | null) {
  const params = new URLSearchParams({ groupId });
  if (cursor) params.set("cursor", cursor);
  return request<{ items: Checkin[]; nextCursor: string | null }>(`/checkins?${params}`);
}

export function createCheckin(input: CreateCheckinInput) {
  return request<{ id: string }>("/checkins", { method: "POST", body: JSON.stringify(input) });
}

export function getComments(checkinId: string) {
  return request<{ comments: Comment[] }>(`/comments/${encodeURIComponent(checkinId)}`);
}

export function postComment(checkinId: string, body: string) {
  return request<{ id: string }>(`/comments/${encodeURIComponent(checkinId)}`, {
    method: "POST",
    body: JSON.stringify({ body })
  });
}

export function addReaction(checkinId: string, emoji: string) {
  return request<{ ok: true }>(`/reactions/${encodeURIComponent(checkinId)}`, {
    method: "POST",
    body: JSON.stringify({ emoji })
  });
}

export function removeReaction(checkinId: string, emoji: string) {
  return request<{ ok: true }>(`/reactions/${encodeURIComponent(checkinId)}/${encodeURIComponent(emoji)}`, {
    method: "DELETE"
  });
}
