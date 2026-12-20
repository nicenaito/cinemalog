import type { Checkin } from "@shared/types";
import { Link, useNavigate } from "@tanstack/react-router";
import { CalendarDays, ExternalLink, MapPin, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { useDeleteCheckin } from "@/hooks/useCheckinMutations";
import { formatDate, formatRelative, formatWatchedOn } from "@/lib/format";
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
  const isDetail = variant === "detail";

  return (
    <article className="bg-card/80 animate-in fade-in slide-in-from-bottom-1 rounded-xl border p-4 shadow-sm backdrop-blur-sm duration-300 sm:p-5">
      <header className="mb-4 flex items-center gap-3">
        <Link to="/users/$userId" params={{ userId: checkin.user.id }} className="rounded-full">
          <UserAvatar user={checkin.user} />
        </Link>
        <div className="min-w-0 flex-1 leading-tight">
          <Link
            to="/users/$userId"
            params={{ userId: checkin.user.id }}
            className="block truncate font-semibold hover:underline"
          >
            {checkin.user.displayName}
          </Link>
          <Link
            to="/checkins/$checkinId"
            params={{ checkinId: checkin.id }}
            className="text-muted-foreground text-xs hover:underline"
          >
            <time dateTime={checkin.createdAt} title={formatDate(checkin.createdAt)}>
              {formatRelative(checkin.createdAt)}
            </time>
            {checkin.updatedAt !== checkin.createdAt && "・編集済み"}
          </Link>
        </div>
        {isOwner && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="チェックインの操作">
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild>
                <Link to="/checkins/$checkinId/edit" params={{ checkinId: checkin.id }}>
                  <Pencil /> 編集
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onSelect={() => setConfirmOpen(true)}>
                <Trash2 /> 削除
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </header>

      <div className="flex gap-4">
        <a href={checkin.movie.url} target="_blank" rel="noopener noreferrer" className="shrink-0" tabIndex={-1}>
          <Poster src={checkin.movie.imageUrl} title={checkin.movie.title} className={isDetail ? "w-28 sm:w-36" : "w-20 sm:w-24"} />
        </a>
        <div className="min-w-0 flex-1 space-y-2">
          <h2 className={cn("font-bold leading-snug text-balance", isDetail ? "text-xl" : "text-lg")}>
            <a
              href={checkin.movie.url}
              target="_blank"
              rel="noopener noreferrer"
              className="decoration-primary/60 underline-offset-4 hover:underline"
            >
              {checkin.movie.title}
              <ExternalLink className="text-muted-foreground ml-1 inline size-3.5 align-baseline" aria-label="(映画.com で開く)" />
            </a>
          </h2>
          <p className="text-muted-foreground flex items-center gap-1.5 text-sm">
            <MapPin className="size-4 shrink-0" aria-hidden />
            <span className="truncate">{checkin.theaterName}</span>
          </p>
          <p className="text-muted-foreground flex items-center gap-1.5 text-sm">
            <CalendarDays className="size-4 shrink-0" aria-hidden />
            {formatWatchedOn(checkin.watchedOn)} 鑑賞
          </p>
          {checkin.rating !== null && <StarDisplay rating={checkin.rating} />}
        </div>
      </div>

      {checkin.review && (
        <p className={cn("mt-4 text-[0.95rem] leading-relaxed break-words whitespace-pre-wrap", !isDetail && "line-clamp-6")}>
          {checkin.review}
        </p>
      )}
      {isDetail && checkin.movie.description && (
        <p className="text-muted-foreground bg-muted/50 mt-4 rounded-lg p-3 text-sm leading-relaxed">
          {checkin.movie.description}
        </p>
      )}

      <footer className="mt-4">
        <ReactionBar checkinId={checkin.id} reactions={checkin.reactions} />
      </footer>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>このチェックインを削除しますか?</AlertDialogTitle>
            <AlertDialogDescription>
              「{checkin.movie.title}」のチェックインと、付いたリアクションが削除されます。元に戻せません。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>キャンセル</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive hover:bg-destructive/90 text-white"
              onClick={() =>
                deleteCheckin.mutate(checkin.id, {
                  onSuccess: () => {
                    if (isDetail) void navigate({ to: "/" });
                  },
                })
              }
            >
              削除する
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </article>
  );
}
