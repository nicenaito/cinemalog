import { createFileRoute } from "@tanstack/react-router";
import { TimelineList } from "@/components/TimelineList";

export const Route = createFileRoute("/_authed/")({
  component: TimelinePage,
});

function TimelinePage() {
  return (
    <>
      <h1 className="sr-only">タイムライン</h1>
      <TimelineList emptyMessage="まだチェックインがありません。最初の 1 本を記録しましょう" />
    </>
  );
}
