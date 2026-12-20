import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Clapperboard, Loader2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { meQuery, timelineQuery } from "@/api/queries";
import { CheckinCard } from "./CheckinCard";
import { EmptyState } from "./EmptyState";
import { Button } from "./ui/button";
import { Skeleton } from "./ui/skeleton";

export function CheckinSkeleton() {
  return (
    <div className="bg-card/60 rounded-xl border p-5">
      <div className="mb-4 flex items-center gap-3">
        <Skeleton className="size-9 rounded-full" />
        <div className="space-y-1.5">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-3 w-16" />
        </div>
      </div>
      <div className="flex gap-4">
        <Skeleton className="aspect-[2/3] w-20 sm:w-24" />
        <div className="flex-1 space-y-2.5">
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-4 w-2/5" />
        </div>
      </div>
    </div>
  );
}

/** 新しい順のチェックイン一覧。下端が見えたら次のページを読み込む。 */
export function TimelineList({ userId, emptyMessage }: { userId?: string; emptyMessage: string }) {
  const me = useQuery(meQuery).data;
  const timeline = useInfiniteQuery(timelineQuery(userId));
  const sentinel = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = timeline;

  useEffect(() => {
    const target = sentinel.current;
    if (!target || !hasNextPage) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && !isFetchingNextPage) void fetchNextPage();
      },
      { rootMargin: "400px 0px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  if (timeline.isPending) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="読み込み中">
        <CheckinSkeleton />
        <CheckinSkeleton />
        <CheckinSkeleton />
      </div>
    );
  }
  if (timeline.isError) {
    return (
      <EmptyState icon={Clapperboard} title="タイムラインを読み込めませんでした">
        <p className="text-muted-foreground text-sm">{timeline.error.message}</p>
        <Button variant="outline" onClick={() => void timeline.refetch()}>
          再読み込み
        </Button>
      </EmptyState>
    );
  }

  const items = timeline.data.pages.flatMap((page) => page.items);
  if (items.length === 0) {
    return (
      <EmptyState icon={Clapperboard} title={emptyMessage}>
        <Button asChild>
          <Link to="/checkins/new">チェックインする</Link>
        </Button>
      </EmptyState>
    );
  }

  return (
    <div className="space-y-4">
      {items.map((checkin) => (
        <CheckinCard key={checkin.id} checkin={checkin} isOwner={checkin.user.id === me?.id} />
      ))}
      <div ref={sentinel} className="flex justify-center py-4">
        {hasNextPage ? (
          <Button variant="ghost" disabled={isFetchingNextPage} onClick={() => void fetchNextPage()}>
            {isFetchingNextPage && <Loader2 className="animate-spin" />}
            もっと見る
          </Button>
        ) : (
          <p className="text-muted-foreground text-sm">ここまでです</p>
        )}
      </div>
    </div>
  );
}
