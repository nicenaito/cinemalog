import { Film } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

/** 映画のポスター。画像が無い・読めない場合はフィルムのアイコンを出す。 */
export function Poster({ src, title, className }: { src: string | null; title: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={cn("bg-muted relative aspect-[2/3] shrink-0 overflow-hidden rounded-md shadow-md", className)}>
      {src && !failed ? (
        <img
          src={src}
          alt={`${title} のポスター`}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="size-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="text-muted-foreground flex size-full items-center justify-center">
          <Film className="size-1/3" aria-hidden />
        </div>
      )}
    </div>
  );
}
