import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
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
      <img src="/favicon.svg" alt="" className="size-7" />
      CinemaLog
    </span>
  );
}

export function AppHeader() {
  const me = useQuery(meQuery).data;
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  const logout = useMutation({
    mutationFn: api.logout,
    onSuccess: async () => {
      queryClient.clear();
      await navigate({ to: "/login" });
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <header className="bg-background/75 sticky top-0 z-40 border-b backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-2xl items-center justify-between gap-2 px-4">
        <Link to="/" aria-label="タイムラインへ">
          <Logo />
        </Link>
        <div className="flex items-center gap-2">
          <Button asChild size="sm" className="rounded-full">
            <Link to="/checkins/new">
              <Plus /> チェックイン
            </Link>
          </Button>
          {me && (
            <DropdownMenu>
              <DropdownMenuTrigger className="focus-visible:ring-ring/50 rounded-full outline-none focus-visible:ring-[3px]" aria-label="アカウントメニュー">
                <UserAvatar user={me} className="size-8" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="truncate">{me.displayName}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link to="/users/$userId" params={{ userId: me.id }}>
                    <User /> 自分のチェックイン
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
