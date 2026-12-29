import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { meQuery, timelineQuery } from "@/api/queries";
import { CheckinCard } from "./CheckinCard";
import { EmptyState } from "./EmptyState";
import { Shelf, ShelfSkeleton } from "./Shelf";
import { Button } from "./ui/button";
import { Skeleton } from "./ui/skeleton";

export function CheckinSkeleton() {
  return (
    <div className="box-section" aria-hidden>
      <div className="box-label py-3">
        <Skeleton className="h-4 w-32" />
      </div>
      <div className="box-body flex gap-3.5">
        <Skeleton className="aspect-[2/3] w-23 shrink-0 rounded-[2px]" />
        <div className="min-w-0 flex-1 space-y-2.5">
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-4 w-2/5" />
        </div>
      </div>
    </div>
  );
}

/** 新しい順のチェックイン一覧。下端が見えたら次のページを読み込む。 */
export function TimelineList({ userId, emptyMessage, view = "list" }: {
  userId?: string;
  emptyMessage: string;
  view?: "list" | "shelf";
}) {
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
      <div className="record-box" aria-busy="true" role="status" aria-label="読み込み中">
        {view === "shelf" ? <ShelfSkeleton /> : (
          <>
            <CheckinSkeleton />
            <CheckinSkeleton />
            <CheckinSkeleton />
          </>
        )}
      </div>
    );
  }
  if (timeline.isError) {
    return (
      <EmptyState label="エラー" title="タイムラインを読み込めませんでした">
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
      <EmptyState label="空のハコ" title={emptyMessage}>
        {(!userId || userId === me?.id) && (
          <Button asChild>
            <Link to="/checkins/new">{userId ? "最初の一本を入れる" : "チェックインする"}</Link>
          </Button>
        )}
      </EmptyState>
    );
  }

  return (
    <div className="space-y-4">
      <div className="record-box">
        {view === "shelf" ? <Shelf items={items} /> : items.map((checkin) => (
          <CheckinCard key={checkin.id} checkin={checkin} isOwner={checkin.user.id === me?.id} />
        ))}
      </div>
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
