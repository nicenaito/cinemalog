import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";
import { isUnauthenticated } from "@/api/client";
import { meQuery } from "@/api/queries";
import { AppHeader } from "@/components/AppHeader";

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
  return (
    <>
      <AppHeader />
      <main className="mx-auto max-w-2xl px-4 pt-6 pb-24">
        <Outlet />
      </main>
    </>
  );
}
