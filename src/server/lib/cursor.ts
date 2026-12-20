import { z } from "zod";

const cursorSchema = z.strictObject({
  createdAt: z.number().int().min(0).max(8.64e15),
  id: z.string().min(1).max(100),
});

export type Cursor = z.infer<typeof cursorSchema>;

function toBase64Url(binary: string): string {
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** (createdAt, id) の組をタイムラインのカーソルにする。同時刻の行は id で順序を決める。 */
export function encodeCursor(row: { createdAt: Date; id: string }): string {
  const json = JSON.stringify({ createdAt: row.createdAt.getTime(), id: row.id });
  const bytes = new TextEncoder().encode(json);
  return toBase64Url(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
}

export function decodeCursor(encoded: string): Cursor | null {
  if (!/^[A-Za-z0-9_-]{1,400}$/.test(encoded)) return null;
  try {
    const binary = atob(encoded.replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    const json = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const parsed = cursorSchema.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
