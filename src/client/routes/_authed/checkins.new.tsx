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
      toast.success("チェックインしました");
      await navigate({ to: "/" });
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <section>
      <h1 className="mx-2 mb-1 text-2xl leading-[1.35] font-extrabold">チェックイン</h1>
      <p className="mx-2 mb-4 text-[0.8125rem] text-muted-foreground">観た映画と映画館を記録しましょう。</p>
      <CheckinForm
        mode="create"
        submitLabel="チェックインする"
        pending={create.isPending}
        onSubmit={(values) => create.mutate(values)}
        onCancel={() => router.history.back()}
      />
    </section>
  );
}
