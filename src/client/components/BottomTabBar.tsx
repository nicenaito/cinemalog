import { Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";

const tabClassName = "relative flex min-h-12 flex-col items-center justify-center gap-0.5 text-center wrap-anywhere text-[0.6875rem] font-bold focus-visible:outline-2 focus-visible:-outline-offset-4 aria-[current=page]:text-tabbar-active aria-[current=page]:before:absolute aria-[current=page]:before:inset-x-0 aria-[current=page]:before:top-0 aria-[current=page]:before:h-[3px] aria-[current=page]:before:bg-tabbar-indicator";

export function BottomTabBar({ userId }: { userId: string }) {
  return (
    <nav
      aria-label="メイン"
      data-bottom-tab-bar
      className="fixed inset-x-0 bottom-0 z-40 grid h-[calc(4rem+env(safe-area-inset-bottom))] grid-cols-3 border-t bg-tabbar pb-[env(safe-area-inset-bottom)] text-tabbar-muted sm:hidden dark:[--ring:var(--lamp)]"
    >
      <Link to="/" activeOptions={{ exact: true }} className={tabClassName}>
        <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-6">
          <path d="M4 5h16v14H4zM4 12h16" />
        </svg>
        タイムライン
      </Link>
      <Link to="/checkins/new" activeOptions={{ exact: true }} className={tabClassName}>
        <span className="grid h-[max(30px,1.5rem)] w-[52px] place-items-center rounded-md bg-primary text-primary-foreground">
          <Plus aria-hidden className="size-5" />
        </span>
        チェックイン
      </Link>
      <Link
        to="/users/$userId"
        params={{ userId }}
        activeOptions={{ exact: true, includeSearch: false }}
        className={tabClassName}
      >
        <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-6">
          <path d="M4 4h16v16H4M4 9h11v6H4" />
        </svg>
        自分のハコ
      </Link>
    </nav>
  );
}
