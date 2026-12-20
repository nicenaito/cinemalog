import { PRESET_EMOJIS } from "@shared/constants";
import type { ReactionSummary } from "@shared/types";
import { SmilePlus } from "lucide-react";
import { useState } from "react";
import { useToggleReaction } from "@/hooks/useCheckinMutations";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

export function ReactionBar({ checkinId, reactions }: { checkinId: string; reactions: ReactionSummary[] }) {
  const toggle = useToggleReaction(checkinId);
  const [open, setOpen] = useState(false);

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {reactions.map((reaction) => (
        <button
          key={reaction.emoji}
          type="button"
          aria-pressed={reaction.mine}
          aria-label={`${reaction.emoji} ${reaction.count} 件${reaction.mine ? "(リアクション済み)" : ""}`}
          onClick={() => toggle.mutate({ emoji: reaction.emoji, add: !reaction.mine })}
          className={cn(
            "focus-visible:ring-ring/50 inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-sm tabular-nums transition-all outline-none focus-visible:ring-[3px] active:scale-95",
            reaction.mine
              ? "border-primary/60 bg-primary/15 text-foreground"
              : "bg-secondary/60 text-muted-foreground hover:bg-secondary",
          )}
        >
          <span className="text-base leading-none">{reaction.emoji}</span>
          {reaction.count}
        </button>
      ))}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon-sm" className="text-muted-foreground rounded-full" aria-label="リアクションを追加">
            <SmilePlus />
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
                  className={cn(
                    "hover:bg-accent focus-visible:ring-ring/50 flex size-10 items-center justify-center rounded-md text-xl transition-transform outline-none focus-visible:ring-[3px] active:scale-90",
                    mine && "bg-primary/15",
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
