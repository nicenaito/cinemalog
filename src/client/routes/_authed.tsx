import { useQuery } from "@tanstack/react-query";
import { Outlet, createFileRoute, redirect, useMatches } from "@tanstack/react-router";
import { isUnauthenticated } from "@/api/client";
import { meQuery } from "@/api/queries";
import { AppHeader } from "@/components/AppHeader";
import { BottomTabBar } from "@/components/BottomTabBar";
import { cn } from "@/lib/utils";

/** ログインが必要な画面のレイアウト。未ログインならログイン画面へ送る。 */
export const Route = createFileRoute("/_authed")({
  beforeLoad: async ({ context, location }) => {
    try {
      await context.queryClient.ensureQueryData(meQuery);
    } catch (error) {
      if (isUnauthenticated(error)) {
        throw redirect({ to: "/login", search: { redirect: location.href } });
      }
      throw error;
    }
  },
  component: AuthedLayout,
});

function AuthedLayout() {
  const me = useQuery(meQuery).data;
  const isForm = useMatches({
    select: (matches) => matches.some(({ routeId }) =>
      routeId === "/_authed/checkins/new" || routeId === "/_authed/checkins/$checkinId/edit",
    ),
  });
  const showTabBar = me && !isForm;
  return (
    <>
      <AppHeader />
      <main className={cn(
        "mx-auto max-w-2xl px-2 pt-3 sm:px-4 sm:pt-5",
        showTabBar ? "pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:pb-12" : "pb-12",
      )}>
        <Outlet />
      </main>
      {showTabBar && <BottomTabBar userId={me.id} />}
    </>
  );
}
