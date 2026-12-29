import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useLinkProps, useNavigate } from "@tanstack/react-router";
import { useLayoutEffect, useRef } from "react";
import { LogOut, Monitor, Moon, Plus, Settings, Sun, User } from "lucide-react";
import { useTheme, type Theme } from "@/hooks/useTheme";
import { toast } from "sonner";
import { api } from "@/api/client";
import { meQuery, queryClient } from "@/api/queries";
import { UserAvatar } from "./UserAvatar";
import { Button } from "./ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";

export function Logo() {
  return (
    <span className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
      <img src="/favicon.svg" alt="" className="size-7 shrink-0" />
      シネハコ
    </span>
  );
}

const navLink = "relative flex min-w-0 items-center px-2 text-center text-sm wrap-anywhere font-bold text-lid-muted hover:text-lid-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 aria-[current=page]:text-lid-foreground aria-[current=page]:after:absolute aria-[current=page]:after:inset-x-0 aria-[current=page]:after:bottom-0 aria-[current=page]:after:h-[3px] aria-[current=page]:after:bg-lamp";

export function AppHeader() {
  const me = useQuery(meQuery).data;
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  const { "aria-current": _current, ...logoLinkProps } = useLinkProps({ to: "/" });
  const headerRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const root = document.documentElement;
    const measure = () => root.style.setProperty("--app-header-height", `${header.getBoundingClientRect().height}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header, { box: "border-box" });
    return () => {
      observer.disconnect();
      root.style.removeProperty("--app-header-height");
    };
  }, []);

  const logout = useMutation({
    mutationFn: api.logout,
    onSuccess: async () => {
      queryClient.clear();
      await navigate({ to: "/login" });
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <header ref={headerRef} data-app-header className="sticky top-0 z-40 bg-lid pt-[env(safe-area-inset-top)] text-lid-foreground [--ring:var(--lamp)]">
      <div className="mx-auto flex min-h-[3.25rem] max-w-2xl items-center justify-between gap-x-2 pr-2 pl-4 sm:flex-wrap sm:px-4">
        <a {...logoLinkProps} aria-label="シネハコ、タイムラインへ" className="flex min-h-11 min-w-0 items-center rounded-md wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2">
          <Logo />
        </a>
        <nav aria-label="メイン" className="hidden min-h-[3.25rem] min-w-0 flex-wrap gap-x-1 self-stretch sm:flex">
          <Link to="/" activeOptions={{ exact: true }} className={navLink}>
            タイムライン
          </Link>
          {me && (
            <Link to="/users/$userId" params={{ userId: me.id }} activeOptions={{ exact: true, includeSearch: false }} className={navLink}>
              自分のハコ
            </Link>
          )}
        </nav>
        <div className="flex min-w-0 max-w-full shrink-0 items-center gap-2">
          <Button asChild className="hidden bg-lamp text-lamp-foreground hover:bg-lamp/90 focus-visible:ring-offset-2 focus-visible:ring-offset-lid sm:inline-flex">
            <Link to="/checkins/new" activeOptions={{ exact: true }}>
              <Plus aria-hidden /> チェックイン
            </Link>
          </Button>
          {me && (
            <DropdownMenu>
              <DropdownMenuTrigger className="grid size-11 shrink-0 place-items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="アカウントメニュー">
                <UserAvatar user={me} className="size-8" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="truncate">{me.displayName}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link to="/users/$userId" params={{ userId: me.id }}>
                    <User /> 自分のハコ
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/settings">
                    <Settings /> 設定
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">表示テーマ</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={theme} onValueChange={(value) => setTheme(value as Theme)}>
                  <DropdownMenuRadioItem value="dark">
                    <Moon /> ダーク
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="light">
                    <Sun /> ライト
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="system">
                    <Monitor /> 端末に合わせる
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => logout.mutate()}>
                  <LogOut /> ログアウト
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
    </header>
  );
}
