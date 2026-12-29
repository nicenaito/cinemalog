import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { userQuery } from "@/api/queries";
import { TimelineList } from "@/components/TimelineList";
import { Button } from "@/components/ui/button";
import { formatProfileDate } from "@/lib/format";

export const Route = createFileRoute("/_authed/users/$userId")({
  validateSearch: (search): { view?: "list" } => ({ view: search.view === "list" ? "list" : undefined }),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(userQuery(params.userId)),
  component: UserPage,
});

function UserPage() {
  const { userId } = Route.useParams();
  const { view } = Route.useSearch();
  const navigate = Route.useNavigate();
  const profile = useQuery(userQuery(userId)).data;

  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-2 px-2 pt-2">
        <div className="min-w-0">
          <h1 className="text-[1.625rem] leading-[1.3] font-extrabold wrap-break-word">{profile?.displayName}のハコ</h1>
          {profile && (
            <p className="text-[0.8125rem] text-muted-foreground">
              {profile.checkinCount} 本を記録、{formatProfileDate(profile.createdAt)}から
            </p>
          )}
        </div>
        <div role="group" aria-label="表示形式" className="inline-flex shrink-0 rounded-md border border-input">
          <Button
            type="button"
            variant={view === "list" ? "ghost" : "default"}
            size="lg"
            className="min-w-11 rounded-r-none px-3 focus-visible:relative focus-visible:z-10"
            aria-pressed={view !== "list"}
            onClick={() => void navigate({ search: {}, replace: true, resetScroll: false })}
          >
            棚
          </Button>
          <Button
            type="button"
            variant={view === "list" ? "default" : "ghost"}
            size="lg"
            className="min-w-11 rounded-l-none px-3 focus-visible:relative focus-visible:z-10"
            aria-pressed={view === "list"}
            onClick={() => void navigate({ search: { view: "list" }, replace: true, resetScroll: false })}
          >
            一覧
          </Button>
        </div>
      </header>
      <TimelineList userId={userId} emptyMessage="まだ空のハコです" view={view === "list" ? "list" : "shelf"} />
    </section>
  );
}
