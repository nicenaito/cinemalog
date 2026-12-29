import type { Checkin } from "@shared/types";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Poster } from "./Poster";
import { Skeleton } from "./ui/skeleton";

const shelfGrid = "-mr-px -mb-px grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5";
const shelfCell = "min-w-0 border-r border-b";

function ShelfTile({ checkin }: { checkin: Checkin }) {
  const [failed, setFailed] = useState(false);
  const { movie } = checkin;
  const hasImage = !!movie.imageUrl && !failed;

  return (
    <li className={shelfCell}>
      <Link
        to="/checkins/$checkinId"
        params={{ checkinId: checkin.id }}
        className="relative block h-full hover:bg-label focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2"
      >
        <p title={checkin.theaterName} className="truncate border-b bg-label px-2 py-1.5 text-[0.6875rem] font-bold">
          {checkin.theaterName}
        </p>
        <div className="space-y-1 px-2.5 py-2.5">
          <Poster src={movie.imageUrl} title={movie.title} align="bottom" decorative={hasImage} onError={() => setFailed(true)} />
          {hasImage && <p className="line-clamp-2 text-[0.8125rem] leading-[1.45] font-extrabold wrap-break-word">{movie.title}</p>}
          {checkin.rating !== null && (
            <span role="img" aria-label={`5 段階中 ${checkin.rating}`} className="block text-xs text-star">
              ★{checkin.rating}
            </span>
          )}
        </div>
      </Link>
    </li>
  );
}

export function Shelf({ items }: { items: Checkin[] }) {
  return (
    <ul className={shelfGrid}>
      {items.map((checkin) => <ShelfTile key={`${checkin.id}:${checkin.movie.imageUrl}`} checkin={checkin} />)}
    </ul>
  );
}

export function ShelfSkeleton() {
  return (
    <div className={shelfGrid} aria-hidden>
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className={shelfCell}>
          <div className="border-b bg-label px-2 py-1.5">
            <Skeleton className="h-4 w-3/4" />
          </div>
          <div className="p-2.5">
            <Skeleton className="aspect-[2/3] rounded-[2px]" />
          </div>
        </div>
      ))}
    </div>
  );
}
