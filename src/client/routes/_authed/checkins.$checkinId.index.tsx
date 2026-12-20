import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { checkinQuery, meQuery } from "@/api/queries";
import { CheckinCard } from "@/components/CheckinCard";
import { CheckinSkeleton } from "@/components/TimelineList";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authed/checkins/$checkinId/")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(checkinQuery(params.checkinId)),
  pendingComponent: CheckinSkeleton,
  component: CheckinDetailPage,
});

function CheckinDetailPage() {
  const { checkinId } = Route.useParams();
  const checkin = useQuery(checkinQuery(checkinId)).data;
  const me = useQuery(meQuery).data;
  if (!checkin) return null;

  return (
    <section className="space-y-4">
      <Button asChild variant="ghost" size="sm" className="-ml-2">
        <Link to="/">
          <ArrowLeft /> タイムライン
        </Link>
      </Button>
      <CheckinCard checkin={checkin} isOwner={checkin.user.id === me?.id} variant="detail" />
    </section>
  );
}
