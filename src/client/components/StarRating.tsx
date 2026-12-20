import { Star } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

export function StarDisplay({ rating, className }: { rating: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-0.5", className)} role="img" aria-label={`5 段階中 ${rating}`}>
      {[1, 2, 3, 4, 5].map((value) => (
        <Star
          key={value}
          aria-hidden
          className={cn("size-4", value <= rating ? "fill-star text-star" : "text-muted-foreground/40")}
        />
      ))}
    </span>
  );
}

/** ★1〜5 の入力。選択中の★をもう一度押すと未評価に戻る。 */
export function StarInput({ value, onChange }: { value: number | null; onChange: (value: number | null) => void }) {
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? value ?? 0;
  return (
    <div className="flex items-center gap-3">
      <div className="flex" role="radiogroup" aria-label="評価" onMouseLeave={() => setHover(null)}>
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={value === star}
            aria-label={`★${star}`}
            className="focus-visible:ring-ring/50 rounded-md p-1 outline-none focus-visible:ring-[3px]"
            onMouseEnter={() => setHover(star)}
            onClick={() => onChange(value === star ? null : star)}
          >
            <Star
              aria-hidden
              className={cn(
                "size-7 transition-transform duration-150 active:scale-90",
                star <= shown ? "fill-star text-star" : "text-muted-foreground/40",
                hover === star && "scale-110",
              )}
            />
          </button>
        ))}
      </div>
      <span className="text-muted-foreground text-sm">{value ? `★${value}` : "未評価"}</span>
    </div>
  );
}
