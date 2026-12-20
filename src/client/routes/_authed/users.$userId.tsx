import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { userQuery } from "@/api/queries";
import { TimelineList } from "@/components/TimelineList";
import { UserAvatar } from "@/components/UserAvatar";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/format";

export const Route = createFileRoute("/_authed/users/$userId")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(userQuery(params.userId)),
  component: UserPage,
});

function UserPage() {
  const { userId } = Route.useParams();
  const profile = useQuery(userQuery(userId)).data;

  return (
    <section className="space-y-6">
      <div className="flex items-center gap-4">
        {profile ? <UserAvatar user={profile} className="size-16 text-2xl" /> : <Skeleton className="size-16 rounded-full" />}
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold">{profile?.displayName}</h1>
          {profile && (
            <p className="text-muted-foreground text-sm">
              <span className="text-foreground font-semibold tabular-nums">{profile.checkinCount}</span> 本を記録・
              {formatDate(profile.createdAt)} から
            </p>
          )}
        </div>
      </div>
      <TimelineList userId={userId} emptyMessage="まだチェックインがありません" />
    </section>
  );
}
