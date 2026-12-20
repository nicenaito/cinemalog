/** 日本時間(JST)の日付を YYYY-MM-DD で返す。 */
export function jstDateString(date: Date): string {
  return new Date(date.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
