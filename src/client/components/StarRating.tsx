import { Star } from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";

export function StarDisplay({ rating, className }: { rating: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-0.5", className)} role="img" aria-label={`5 段階中 ${rating}`}>
      {[1, 2, 3, 4, 5].map((value) => (
        <Star
          key={value}
          aria-hidden
          className={cn("size-4", value <= rating ? "fill-star text-star" : "text-muted-foreground")}
        />
      ))}
    </span>
  );
}

/** ★1〜5 の入力。選択中の★をもう一度押すと未評価に戻る。 */
export function StarInput({ value, onChange, labelledBy }: {
  value: number | null;
  onChange: (value: number | null) => void;
  labelledBy: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [focusedStar, setFocusedStar] = useState(1);
  const shown = hover ?? value ?? 0;

  function handleArrow(event: KeyboardEvent<HTMLButtonElement>, star: number) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (star - 1 + step + 5) % 5 + 1;
    const buttons = event.currentTarget.parentElement?.querySelectorAll("button");
    buttons?.[next - 1]?.focus();
    setHover(null);
    onChange(next);
  }

  return (
    <div className="flex flex-wrap items-center gap-x-2">
      <div className="flex w-55 max-w-full min-w-0" role="radiogroup" aria-labelledby={labelledBy} onMouseLeave={() => setHover(null)}>
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={value === star}
            aria-label={`★${star}`}
            tabIndex={star === (value ?? focusedStar) ? 0 : -1}
            className="grid h-11 min-w-0 flex-1 place-items-center rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            onFocus={() => setFocusedStar(star)}
            onKeyDown={(event) => handleArrow(event, star)}
            onMouseEnter={() => setHover(star)}
            onClick={() => onChange(value === star ? null : star)}
          >
            <Star
              aria-hidden
              className={cn("size-7 max-w-full", star <= shown ? "fill-star text-star" : "text-muted-foreground")}
            />
          </button>
        ))}
      </div>
      <span className="text-sm text-muted-foreground">{value ? `★${value}` : "未評価"}</span>
    </div>
  );
}
