import type { Checkin } from "@shared/types";
import { Link, useNavigate } from "@tanstack/react-router";
import { ExternalLink, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { useDeleteCheckin } from "@/hooks/useCheckinMutations";
import { formatDate, formatRelative, formatTicketDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Poster } from "./Poster";
import { ReactionBar } from "./ReactionBar";
import { StarDisplay } from "./StarRating";
import { UserAvatar } from "./UserAvatar";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "./ui/alert-dialog";
import { Button } from "./ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./ui/dropdown-menu";

type Props = {
  checkin: Checkin;
  isOwner: boolean;
  /** 一覧では感想を数行で切り、詳細ページでは全文を出す */
  variant?: "timeline" | "detail";
};

export function CheckinCard({ checkin, isOwner, variant = "timeline" }: Props) {
  const navigate = useNavigate();
  const deleteCheckin = useDeleteCheckin();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const restoreMenuFocus = useRef(true);
  const isDetail = variant === "detail";

  const { movie } = checkin;
  const reviewRef = useRef<HTMLParagraphElement>(null);
  const [reviewClipped, setReviewClipped] = useState(false);

  useLayoutEffect(() => {
    const review = reviewRef.current;
    if (!review || isDetail) return;
    const measure = () => setReviewClipped(review.scrollHeight - review.clientHeight > 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(review);
    return () => observer.disconnect();
  }, [checkin.review, isDetail]);

  const detailLink = { to: "/checkins/$checkinId", params: { checkinId: checkin.id } } as const;

  return (
    <article className="box-section">
      <header className="box-label flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
        <span className="min-w-0 flex-[1_1_8em] wrap-break-word">{checkin.theaterName}</span>
        <span className="ml-auto shrink-0 text-[0.8125rem] font-normal whitespace-nowrap text-muted-foreground">
          <span className="sr-only">鑑賞日 </span>
          <time dateTime={checkin.watchedOn}>{formatTicketDate(checkin.watchedOn)}</time>
        </span>
      </header>

      <div className="box-body space-y-3">
        <div className="flex items-start gap-3.5">
          {isDetail ? (
            <Poster src={movie.imageUrl} title={movie.title} className="w-28 max-w-[45%] sm:w-40" decorative />
          ) : (
            <Link {...detailLink} className="w-23 max-w-[45%] shrink-0" tabIndex={-1} aria-hidden>
              <Poster src={movie.imageUrl} title={movie.title} decorative />
            </Link>
          )}
          <div className="min-w-0 flex-1 space-y-1.5">
            {isDetail ? (
              <h1 className="text-2xl leading-[1.35] font-extrabold wrap-break-word">{movie.title}</h1>
            ) : (
              <h2 className="text-xl leading-[1.35] font-extrabold wrap-break-word">
                <Link
                  {...detailLink}
                  className="inline-block max-w-full align-top underline decoration-1 decoration-muted-foreground underline-offset-[5px] hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  {movie.title}
                </Link>
              </h2>
            )}
            {checkin.rating !== null && <StarDisplay rating={checkin.rating} className="flex" />}
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[0.8125rem]">
              <Link
                to="/users/$userId"
                params={{ userId: checkin.user.id }}
                className="inline-flex min-w-0 items-center gap-2 rounded-md font-bold hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                <span aria-hidden><UserAvatar user={checkin.user} className="size-7" /></span>
                <span className="min-w-0 wrap-break-word">{checkin.user.displayName}</span>
              </Link>
              <span className="text-muted-foreground">
                <time dateTime={checkin.createdAt} title={formatDate(checkin.createdAt)}>
                  {formatRelative(checkin.createdAt)}
                </time>
                {checkin.updatedAt !== checkin.createdAt && " 編集済み"}
              </span>
            </div>
          </div>
        </div>

        {checkin.review && (
          <div>
            <p
              ref={reviewRef}
              className={cn("text-[0.9375rem] leading-[1.7] wrap-break-word whitespace-pre-wrap", !isDetail && "line-clamp-6")}
            >
              {checkin.review}
            </p>
            {!isDetail && reviewClipped && (
              <Link
                {...detailLink}
                className="inline-flex min-h-11 items-center rounded-md text-sm text-primary underline underline-offset-4 focus-visible:outline-2"
              >
                感想の続きを読む<span className="sr-only"> {movie.title}</span>
              </Link>
            )}
          </div>
        )}

        {isDetail && (
          <section className="space-y-3 border-t pt-3">
            <h2 className="font-extrabold">作品について</h2>
            {movie.description && <p className="text-[0.9375rem] leading-[1.7] wrap-break-word">{movie.description}</p>}
            <Button asChild variant="outline" size="lg">
              <a href={movie.url} target="_blank" rel="noopener noreferrer">
                映画.comで開く<ExternalLink aria-hidden /><span className="sr-only">(新しいタブ)</span>
              </a>
            </Button>
          </section>
        )}

        <footer className="flex items-center justify-between gap-2">
          <ReactionBar checkinId={checkin.id} reactions={checkin.reactions} />
          {isOwner && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button ref={menuTrigger} variant="ghost" size="icon-lg" className="text-muted-foreground" aria-label="チェックインの操作">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem asChild>
                  <Link to="/checkins/$checkinId/edit" params={{ checkinId: checkin.id }}>
                    <Pencil /> 編集
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onSelect={() => {
                  restoreMenuFocus.current = true;
                  setConfirmOpen(true);
                }}>
                  <Trash2 /> 削除
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </footer>
      </div>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (restoreMenuFocus.current) menuTrigger.current?.focus();
        }}>
          <AlertDialogHeader>
            <AlertDialogTitle>このチェックインを削除しますか?</AlertDialogTitle>
            <AlertDialogDescription>
              「{checkin.movie.title}」のチェックインと、付いたリアクションが削除されます。元に戻せません。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>キャンセル</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                restoreMenuFocus.current = false;
                deleteCheckin.mutate(checkin.id, {
                  onSuccess: () => {
                    if (isDetail) void navigate({ to: "/" });
                  },
                });
              }}
            >
              削除する
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </article>
  );
}
