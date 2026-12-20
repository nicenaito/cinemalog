import { Link } from "@tanstack/react-router";
import { Clapperboard } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./ui/button";

function Fallback({ eyebrow, title, children }: { eyebrow: string; title: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-[70dvh] max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      <Clapperboard className="text-primary size-10" aria-hidden />
      <p className="text-muted-foreground text-sm font-medium tracking-widest">{eyebrow}</p>
      <h1 className="text-2xl font-bold">{title}</h1>
      {children}
    </main>
  );
}

export function NotFoundPage() {
  return (
    <Fallback eyebrow="404" title="ページが見つかりません">
      <p className="text-muted-foreground">お探しのページは削除されたか、URL が間違っている可能性があります。</p>
      <Button asChild>
        <Link to="/">タイムラインへ戻る</Link>
      </Button>
    </Fallback>
  );
}

export function ErrorPage({ error }: { error: unknown }) {
  return (
    <Fallback eyebrow="エラー" title="表示できませんでした">
      <p className="text-muted-foreground">{error instanceof Error ? error.message : "問題が発生しました。"}</p>
      <div className="flex gap-2">
        <Button variant="outline" onClick={() => window.location.reload()}>
          再読み込み
        </Button>
        <Button asChild>
          <Link to="/">タイムラインへ戻る</Link>
        </Button>
      </div>
    </Fallback>
  );
}
