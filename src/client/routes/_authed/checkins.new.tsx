import { useMutation } from "@tanstack/react-query";
import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { toast } from "sonner";
import { api } from "@/api/client";
import { queryClient } from "@/api/queries";
import { CheckinForm } from "@/components/CheckinForm";

export const Route = createFileRoute("/_authed/checkins/new")({
  component: NewCheckinPage,
});

function NewCheckinPage() {
  const navigate = useNavigate();
  const router = useRouter();
  const create = useMutation({
    mutationFn: api.createCheckin,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["checkins"] });
      void queryClient.invalidateQueries({ queryKey: ["user"] });
      toast.success("チェックインしました 🎬");
      await navigate({ to: "/" });
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <section>
      <h1 className="mb-1 text-2xl font-bold">チェックイン</h1>
      <p className="text-muted-foreground mb-6 text-sm">観た映画と映画館を記録しましょう。</p>
      <div className="bg-card/80 rounded-xl border p-4 sm:p-6">
        <CheckinForm
          mode="create"
          submitLabel="チェックインする"
          pending={create.isPending}
          onSubmit={(values) => create.mutate(values)}
          onCancel={() => router.history.back()}
        />
      </div>
    </section>
  );
}
