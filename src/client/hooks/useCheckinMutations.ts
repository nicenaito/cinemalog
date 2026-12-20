import { useMutation } from "@tanstack/react-query";
import type { ReactionSummary } from "@shared/types";
import { toast } from "sonner";
import { api } from "@/api/client";
import { queryClient, updateCachedCheckin } from "@/api/queries";

function toggleLocally(reactions: ReactionSummary[], emoji: string, add: boolean): ReactionSummary[] {
  const existing = reactions.find((reaction) => reaction.emoji === emoji);
  if (add) {
    if (existing?.mine) return reactions;
    return existing
      ? reactions.map((reaction) => (reaction.emoji === emoji ? { ...reaction, count: reaction.count + 1, mine: true } : reaction))
      : [...reactions, { emoji, count: 1, mine: true }];
  }
  if (!existing?.mine) return reactions;
  return reactions
    .map((reaction) => (reaction.emoji === emoji ? { ...reaction, count: reaction.count - 1, mine: false } : reaction))
    .filter((reaction) => reaction.count > 0);
}

/** リアクションの付け外し。押した瞬間に画面へ反映し、失敗したら取り直す。 */
export function useToggleReaction(checkinId: string) {
  return useMutation({
    mutationFn: ({ emoji, add }: { emoji: string; add: boolean }) =>
      add ? api.addReaction(checkinId, emoji) : api.removeReaction(checkinId, emoji),
    onMutate: ({ emoji, add }) => {
      updateCachedCheckin(checkinId, (checkin) => ({ ...checkin, reactions: toggleLocally(checkin.reactions, emoji, add) }));
    },
    onSuccess: ({ reactions }) => {
      updateCachedCheckin(checkinId, (checkin) => ({ ...checkin, reactions }));
    },
    onError: (error) => {
      toast.error(error.message);
      void queryClient.invalidateQueries({ queryKey: ["checkins"] });
      void queryClient.invalidateQueries({ queryKey: ["checkin", checkinId] });
    },
  });
}

export function useDeleteCheckin() {
  return useMutation({
    mutationFn: (checkinId: string) => api.deleteCheckin(checkinId),
    onSuccess: (_data, checkinId) => {
      queryClient.removeQueries({ queryKey: ["checkin", checkinId] });
      void queryClient.invalidateQueries({ queryKey: ["checkins"] });
      void queryClient.invalidateQueries({ queryKey: ["user"] });
      toast.success("チェックインを削除しました");
    },
    onError: (error) => toast.error(error.message),
  });
}
