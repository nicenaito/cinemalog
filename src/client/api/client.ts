import type {
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/browser";
import type { CheckinInput, CheckinUpdateInput } from "@shared/schemas";
import type { Checkin, CheckinPage, Me, Movie, Passkey, ReactionSummary, UserProfile } from "@shared/types";

/** API の `{ error, code }` を包む例外。status で未認証(401)などを判定できる。 */
export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export const isUnauthenticated = (error: unknown) => error instanceof ApiError && error.status === 401;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      credentials: "same-origin",
      ...init,
      headers: {
        Accept: "application/json",
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiError(0, "通信できませんでした。ネットワークを確認してください");
  }
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  const data: unknown = text ? JSON.parse(text) : null;
  if (!response.ok) {
    const body = (data ?? {}) as { error?: unknown; code?: unknown };
    throw new ApiError(
      response.status,
      typeof body.error === "string" ? body.error : `リクエストに失敗しました(${response.status})`,
      typeof body.code === "string" ? body.code : undefined,
    );
  }
  return data as T;
}

const post = <T>(path: string, body: unknown = {}) => request<T>(path, { method: "POST", body: JSON.stringify(body) });
const patch = <T>(path: string, body: unknown) => request<T>(path, { method: "PATCH", body: JSON.stringify(body) });
const del = <T>(path: string) => request<T>(path, { method: "DELETE" });

function query(params: Record<string, string | number | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined) search.set(key, String(value));
  const text = search.toString();
  return text ? `?${text}` : "";
}

export const api = {
  authConfig: () => request<{ registrationCodeRequired: boolean }>("/api/auth/config"),
  registerOptions: (input: { displayName: string; registrationCode?: string }) =>
    post<PublicKeyCredentialCreationOptionsJSON>("/api/auth/register/options", input),
  registerVerify: (response: RegistrationResponseJSON) => post<Me>("/api/auth/register/verify", { response }),
  loginOptions: () => post<PublicKeyCredentialRequestOptionsJSON>("/api/auth/login/options"),
  loginVerify: (response: AuthenticationResponseJSON) => post<Me>("/api/auth/login/verify", { response }),
  logout: () => del<void>("/api/auth/session"),

  me: () => request<Me>("/api/me"),
  updateMe: (input: { displayName: string }) => patch<Me>("/api/me", input),
  deleteAccount: () => del<void>("/api/me"),
  revokeAllSessions: () => del<void>("/api/me/sessions"),
  passkeys: () => request<{ items: Passkey[] }>("/api/me/passkeys"),
  addPasskeyOptions: () => post<PublicKeyCredentialCreationOptionsJSON>("/api/me/passkeys/options"),
  addPasskeyVerify: (response: RegistrationResponseJSON) => post<void>("/api/me/passkeys/verify", { response }),
  renamePasskey: (id: string, name: string) => patch<void>(`/api/me/passkeys/${encodeURIComponent(id)}`, { name }),
  deletePasskey: (id: string) => del<void>(`/api/me/passkeys/${encodeURIComponent(id)}`),

  user: (id: string) => request<UserProfile>(`/api/users/${encodeURIComponent(id)}`),
  previewMovie: (url: string) => post<Movie>("/api/movies/preview", { url }),

  checkins: (params: { cursor?: string; userId?: string; limit?: number } = {}) =>
    request<CheckinPage>(`/api/checkins${query(params)}`),
  checkin: (id: string) => request<Checkin>(`/api/checkins/${encodeURIComponent(id)}`),
  createCheckin: (input: CheckinInput) => post<Checkin>("/api/checkins", input),
  updateCheckin: (id: string, input: CheckinUpdateInput) => patch<Checkin>(`/api/checkins/${encodeURIComponent(id)}`, input),
  deleteCheckin: (id: string) => del<void>(`/api/checkins/${encodeURIComponent(id)}`),
  addReaction: (id: string, emoji: string) =>
    post<{ reactions: ReactionSummary[] }>(`/api/checkins/${encodeURIComponent(id)}/reactions`, { emoji }),
  removeReaction: (id: string, emoji: string) =>
    del<{ reactions: ReactionSummary[] }>(`/api/checkins/${encodeURIComponent(id)}/reactions/${encodeURIComponent(emoji)}`),
};
