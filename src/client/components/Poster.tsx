import { useState } from "react";
import { cn } from "@/lib/utils";

type PosterProps = {
  src: string | null;
  title: string;
  className?: string;
  decorative?: boolean;
  align?: "top" | "bottom";
  onError?: () => void;
};

export function Poster(props: PosterProps) {
  return <PosterFrame key={props.src} {...props} />;
}

/** 画像が無い・読めない場合は、同じ寸法で作品名を表示する。 */
function PosterFrame({ src, title, className, decorative = false, align = "top", onError }: PosterProps) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={cn("aspect-[2/3] shrink-0 overflow-hidden rounded-[2px]", className)}>
      {src && !failed ? (
        <img
          src={src}
          alt={decorative ? "" : title}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className={cn("size-full object-contain", align === "top" ? "object-top" : "object-bottom")}
          onError={() => {
            setFailed(true);
            onError?.();
          }}
        />
      ) : (
        <div aria-hidden={decorative || undefined} className="relative flex size-full items-center bg-label p-2 after:pointer-events-none after:absolute after:inset-0 after:rounded-[2px] after:border after:border-border text-[0.8125rem] leading-[1.45] font-extrabold">
          <span className="line-clamp-5 wrap-anywhere">{title}</span>
        </div>
      )}
    </div>
  );
}
