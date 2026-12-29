import { PRESET_EMOJIS } from "@shared/constants";
import type { ReactionSummary } from "@shared/types";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useToggleReaction } from "@/hooks/useCheckinMutations";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

export function ReactionBar({ checkinId, reactions }: { checkinId: string; reactions: ReactionSummary[] }) {
  const toggle = useToggleReaction(checkinId);
  const [open, setOpen] = useState(false);

  return (
    <div className="flex flex-wrap items-center gap-2">
      {reactions.map((reaction) => (
        <button
          key={reaction.emoji}
          type="button"
          aria-pressed={reaction.mine}
          aria-label={`${reaction.emoji} ${reaction.count} 件${reaction.mine ? "(リアクション済み)" : ""}`}
          onClick={() => toggle.mutate({ emoji: reaction.emoji, add: !reaction.mine })}
          className={cn(
            "inline-flex h-9 min-w-11 items-center justify-center gap-1.5 rounded-md text-sm text-foreground tabular-nums outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
            reaction.mine
              ? "border-2 border-primary bg-primary/15 px-[9px]"
              : "border border-input bg-transparent px-2.5 hover:bg-accent",
          )}
        >
          <span className="text-base leading-none">{reaction.emoji}</span>
          {reaction.count}
        </button>
      ))}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" size="icon" className="min-w-11 text-foreground" aria-label="リアクションを追加">
            <Plus aria-hidden />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-1.5" align="start">
          <div className="grid grid-cols-4 gap-1">
            {PRESET_EMOJIS.map((emoji) => {
              const mine = reactions.some((reaction) => reaction.emoji === emoji && reaction.mine);
              return (
                <button
                  key={emoji}
                  type="button"
                  aria-label={mine ? `${emoji} を取り消す` : `${emoji} でリアクション`}
                  aria-pressed={mine}
                  className={cn(
                    "flex size-11 items-center justify-center rounded-md text-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
                    mine ? "border-2 border-primary bg-primary/15" : "hover:bg-accent",
                  )}
                  onClick={() => {
                    toggle.mutate({ emoji, add: !mine });
                    setOpen(false);
                  }}
                >
                  {emoji}
                </button>
              );
            })}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
