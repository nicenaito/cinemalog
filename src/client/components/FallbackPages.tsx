import { Link, useMatches } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Button } from "./ui/button";

function Fallback({ label, title, children }: { label: string; title: string; children: ReactNode }) {
  const inAuthedLayout = useMatches({
    select: (matches) => matches.some(({ routeId, status }) => routeId === "/_authed" && status === "success"),
  });
  const Container = inAuthedLayout ? "div" : "main";
  return (
    <Container className="mx-auto grid min-h-[70dvh] max-w-md content-center px-2">
      <div className="record-box">
        <p className="box-label">{label}</p>
        <div className="box-body space-y-3">
          <h1 className="text-2xl leading-[1.35] font-extrabold">{title}</h1>
          {children}
        </div>
      </div>
    </Container>
  );
}

export function NotFoundPage() {
  return (
    <Fallback label="404" title="ページが見つかりません">
      <p className="text-[0.9375rem] leading-[1.7] wrap-break-word text-muted-foreground">お探しのページは削除されたか、URL が間違っている可能性があります。</p>
      <Button asChild>
        <Link to="/">タイムラインへ戻る</Link>
      </Button>
    </Fallback>
  );
}

export function ErrorPage({ error }: { error: unknown }) {
  return (
    <Fallback label="エラー" title="表示できませんでした">
      <p className="text-[0.9375rem] leading-[1.7] wrap-break-word text-muted-foreground">{error instanceof Error ? error.message : "問題が発生しました。"}</p>
      <div className="flex flex-wrap gap-2">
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
