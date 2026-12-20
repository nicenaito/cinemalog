import { QueryClient, infiniteQueryOptions, queryOptions, type InfiniteData } from "@tanstack/react-query";
import type { Checkin, CheckinPage } from "@shared/types";
import { ApiError, api } from "./client";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: (failureCount, error) => !(error instanceof ApiError && error.status < 500) && failureCount < 2,
    },
  },
});

export const meQuery = queryOptions({ queryKey: ["me"], queryFn: api.me, staleTime: 5 * 60_000, retry: false });
export const authConfigQuery = queryOptions({ queryKey: ["auth-config"], queryFn: api.authConfig, staleTime: Infinity });
export const passkeysQuery = queryOptions({ queryKey: ["passkeys"], queryFn: api.passkeys });
export const userQuery = (id: string) => queryOptions({ queryKey: ["user", id], queryFn: () => api.user(id) });
export const checkinQuery = (id: string) => queryOptions({ queryKey: ["checkin", id], queryFn: () => api.checkin(id) });

export const timelineQuery = (userId?: string) =>
  infiniteQueryOptions({
    queryKey: ["checkins", { userId: userId ?? null }],
    queryFn: ({ pageParam }) => api.checkins({ cursor: pageParam, userId }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

/** タイムライン・詳細のキャッシュにある同じチェックインをまとめて書き換える。 */
export function updateCachedCheckin(checkinId: string, update: (checkin: Checkin) => Checkin) {
  queryClient.setQueriesData<InfiniteData<CheckinPage>>({ queryKey: ["checkins"] }, (data) =>
    data
      ? {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            items: page.items.map((item) => (item.id === checkinId ? update(item) : item)),
          })),
        }
      : data,
  );
  queryClient.setQueryData<Checkin>(["checkin", checkinId], (data) => (data ? update(data) : data));
}
