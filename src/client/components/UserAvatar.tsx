import type { UserSummary } from "@shared/types";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback } from "./ui/avatar";

/** ユーザー ID から色相を決め、人ごとに見分けやすいイニシャルアバターにする。 */
function hueOf(id: string): number {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % 360;
}

export function UserAvatar({ user, className }: { user: UserSummary; className?: string }) {
  const hue = hueOf(user.id);
  return (
    <Avatar className={cn("size-9", className)}>
      <AvatarFallback
        className="font-semibold text-white"
        style={{ background: `linear-gradient(135deg, oklch(0.6 0.14 ${hue}), oklch(0.45 0.14 ${(hue + 40) % 360}))` }}
      >
        {Array.from(user.displayName)[0] ?? "?"}
      </AvatarFallback>
    </Avatar>
  );
}
