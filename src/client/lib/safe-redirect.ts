/** ログインの戻り先には同一オリジンの絶対パスだけを受け付ける。 */
export function safeRedirect(value: unknown, origin: string): string | undefined {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.startsWith("/\\") ||
    /[\u0000-\u001f\u007f-\u009f]/u.test(value)
  ) {
    return undefined;
  }

  try {
    const url = new URL(value, origin);
    // パスの正規化後も、オリジンなしで渡せる形に限る。
    if (url.origin === origin && !url.pathname.startsWith("//")) return value;
  } catch {
    return undefined;
  }
}
