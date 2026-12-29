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

const ticketDateOptions = {
  month: "long", day: "numeric", weekday: "short", timeZone: "Asia/Tokyo",
} as const;
const ticketThisYear = new Intl.DateTimeFormat("ja-JP", ticketDateOptions);
const ticketOtherYear = new Intl.DateTimeFormat("ja-JP", { ...ticketDateOptions, year: "numeric" });

/** YYYY-MM-DD の鑑賞日を日本時間で表示し、今年だけ年を省く。 */
export function formatTicketDate(date: string, today = todayJst()): string {
  const formatter = date.slice(0, 4) === today.slice(0, 4) ? ticketThisYear : ticketOtherYear;
  return formatter.format(new Date(`${date}T00:00:00+09:00`));
}

const profileDate = new Intl.DateTimeFormat("ja-JP", {
  year: "numeric", month: "long", day: "numeric", timeZone: "Asia/Tokyo",
});

export function formatProfileDate(iso: string): string {
  return profileDate.format(new Date(iso));
}

/** 日本時間の今日を YYYY-MM-DD で返す。 */
export function todayJst(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}
