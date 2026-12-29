import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { checkinQuery, meQuery } from "@/api/queries";
import { CheckinCard } from "@/components/CheckinCard";
import { CheckinSkeleton } from "@/components/TimelineList";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authed/checkins/$checkinId/")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(checkinQuery(params.checkinId)),
  pendingComponent: () => (
    <div className="record-box" aria-busy="true" role="status" aria-label="読み込み中">
      <CheckinSkeleton />
    </div>
  ),
  component: CheckinDetailPage,
});

function CheckinDetailPage() {
  const { checkinId } = Route.useParams();
  const checkin = useQuery(checkinQuery(checkinId)).data;
  const me = useQuery(meQuery).data;
  if (!checkin) return null;

  return (
    <section className="space-y-4">
      <Button asChild variant="ghost" size="lg">
        <Link to="/">
          <ArrowLeft aria-hidden /> タイムラインに戻る
        </Link>
      </Button>
      <div className="record-box">
        <CheckinCard checkin={checkin} isOwner={checkin.user.id === me?.id} variant="detail" />
      </div>
    </section>
  );
}
