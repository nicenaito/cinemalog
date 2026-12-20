import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, notFound, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { api } from "@/api/client";
import { checkinQuery, meQuery, queryClient, updateCachedCheckin } from "@/api/queries";
import { CheckinForm } from "@/components/CheckinForm";

export const Route = createFileRoute("/_authed/checkins/$checkinId/edit")({
  loader: async ({ context, params }) => {
    const [checkin, me] = await Promise.all([
      context.queryClient.ensureQueryData(checkinQuery(params.checkinId)),
      context.queryClient.ensureQueryData(meQuery),
    ]);
    if (checkin.user.id !== me.id) throw notFound();
  },
  component: EditCheckinPage,
});

function EditCheckinPage() {
  const { checkinId } = Route.useParams();
  const navigate = useNavigate();
  const checkin = useQuery(checkinQuery(checkinId)).data;
  const update = useMutation({
    mutationFn: (values: Parameters<typeof api.updateCheckin>[1]) => api.updateCheckin(checkinId, values),
    onSuccess: async (updated) => {
      updateCachedCheckin(checkinId, () => updated);
      toast.success("チェックインを更新しました");
      await navigate({ to: "/checkins/$checkinId", params: { checkinId } });
    },
    onError: (error) => toast.error(error.message),
  });
  if (!checkin) return null;

  return (
    <section>
      <h1 className="mb-6 text-2xl font-bold">チェックインを編集</h1>
      <div className="bg-card/80 rounded-xl border p-4 sm:p-6">
        <CheckinForm
          mode="edit"
          movie={checkin.movie}
          initial={checkin}
          submitLabel="保存する"
          pending={update.isPending}
          onSubmit={({ theaterName, watchedOn, rating, review }) => update.mutate({ theaterName, watchedOn, rating, review })}
          onCancel={() => void navigate({ to: "/checkins/$checkinId", params: { checkinId } })}
        />
      </div>
    </section>
  );
}
