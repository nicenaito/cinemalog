const relative = new Intl.RelativeTimeFormat("ja", { numeric: "auto" });
const dateFormatter = new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "long", day: "numeric", weekday: "short" });

/** 「3 分前」「昨日」のような相対時刻。1 週間を過ぎたら日付にする。 */
export function formatRelative(iso: string, now = Date.now()): string {
  const diffSeconds = Math.round((new Date(iso).getTime() - now) / 1000);
  const abs = Math.abs(diffSeconds);
  if (abs < 60) return "たった今";
  if (abs < 3600) return relative.format(Math.round(diffSeconds / 60), "minute");
  if (abs < 86400) return relative.format(Math.round(diffSeconds / 3600), "hour");
  if (abs < 7 * 86400) return relative.format(Math.round(diffSeconds / 86400), "day");
  return formatDate(iso);
}

export function formatDate(iso: string): string {
  return dateFormatter.format(new Date(iso));
}

/** YYYY-MM-DD(JST の日付)を「2026年12月1日(火)」にする。 */
export function formatWatchedOn(date: string): string {
  return dateFormatter.format(new Date(`${date}T00:00:00+09:00`));
}

/** 日本時間の今日を YYYY-MM-DD で返す。 */
export function todayJst(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}
