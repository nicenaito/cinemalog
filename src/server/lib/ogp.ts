import { eq } from "drizzle-orm";
import { movieUrlSchema } from "../../shared/schemas";
import type { Database } from "../db";
import { movies } from "../db/schema";
import { ApiError } from "./http";

type Ogp = { title: string; imageUrl: string | null; description: string | null };

const MAX_FIELD_LENGTH = 500;
const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 8000;
const MAX_RESPONSE_BYTES = 1024 * 1024;
const DEFAULT_TTL_SECONDS = 7 * 24 * 60 * 60;

class MetaCollector {
  readonly data: { title?: string; image?: string; description?: string } = {};

  element(element: Element) {
    const key = element.getAttribute("property") ?? element.getAttribute("name");
    const content = element.getAttribute("content")?.trim();
    if (!key || !content) return;
    if (key === "og:title") this.data.title ??= content;
    else if (key === "og:image") this.data.image ??= content;
    else if (key === "og:description") this.data.description = content;
    else if (key === "description") this.data.description ??= content;
  }
}

/** 「作品名 : 作品情報・キャスト・あらすじ - 映画.com」のような接尾辞を落とす。 */
export function cleanMovieTitle(raw: string): string {
  const title = raw
    .replace(/\s*[-|｜]\s*映画\.com\s*$/u, "")
    .replace(/\s*[:：]\s*(作品情報|映画情報|上映スケジュール|作品).*$/u, "")
    .trim();
  return (title || raw.trim()).slice(0, MAX_FIELD_LENGTH);
}

/** og:image は公開画面の CSP で許可した HTTPS ホストに限る。 */
function safeImageUrl(value: string | undefined, base: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value, base);
    const host = url.hostname;
    const allowedHost = host === "eiga.com" || host.endsWith(".eiga.com") || host === "eiga.k-img.com";
    // 映画.com の「画像なし」プレースホルダーは、ポスター無しとして扱う
    if (!allowedHost || url.protocol !== "https:" || url.port || url.username || url.password || /\/noimg[^/]*$/.test(url.pathname)) return null;
    return url.toString().slice(0, 2048);
  } catch {
    return null;
  }
}

async function readResponsePrefix(body: ReadableStream<Uint8Array>, signal: AbortSignal) {
  const reader = body.getReader();
  const bytes = new Uint8Array(MAX_RESPONSE_BYTES);
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  let size = 0;

  try {
    signal.throwIfAborted();
    while (size < bytes.length) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      const chunk = value.subarray(0, bytes.length - size);
      bytes.set(chunk, size);
      size += chunk.byteLength;
    }
    return bytes.subarray(0, size);
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
    reader.releaseLock();
  }
}

/**
 * 映画.com の OGP を取得する。リダイレクトは自動で追わず、遷移先も映画.com であることを
 * 1 回ずつ確かめてから追う(SSRF 対策)。応答は上限まで読み取り、HTMLRewriter でパースする。
 */
export async function fetchEigaOgp(url: string): Promise<Ogp> {
  const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await fetch(current, {
      redirect: "manual",
      headers: { "user-agent": "CinehakoBot/1.0", accept: "text/html" },
      signal,
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      void response.body?.cancel().catch(() => {});
      if (!location) throw new Error("redirect without location");
      const next = movieUrlSchema.safeParse(new URL(location, current).toString());
      if (!next.success) throw new Error("redirected outside eiga.com");
      current = next.data;
      continue;
    }

    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      throw new Error(`OGP fetch failed: ${response.status}`);
    }
    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("text/html")) {
      void response.body?.cancel().catch(() => {});
      throw new Error("OGP fetch returned non-HTML");
    }

    const collector = new MetaCollector();
    const body = response.body && await readResponsePrefix(response.body, signal);
    const limited = new Response(body, { headers: { "content-type": contentType } });
    await new HTMLRewriter().on("meta", collector).transform(limited).arrayBuffer();
    signal.throwIfAborted();
    if (!collector.data.title) throw new Error("og:title not found");
    return {
      title: cleanMovieTitle(collector.data.title),
      imageUrl: safeImageUrl(collector.data.image, current),
      description: collector.data.description?.slice(0, MAX_FIELD_LENGTH) ?? null,
    };
  }
  throw new Error("too many redirects");
}

/** 映画情報をキャッシュから返す。TTL を過ぎていれば取り直し、失敗したら古いキャッシュで続ける。 */
export async function getOrFetchMovie(db: Database, normalizedUrl: string, ttlSecondsValue: string | undefined) {
  const ttlSeconds = Number(ttlSecondsValue) > 0 ? Number(ttlSecondsValue) : DEFAULT_TTL_SECONDS;
  const [cached] = await db.select().from(movies).where(eq(movies.url, normalizedUrl)).limit(1);
  const now = Date.now();
  if (cached && now - cached.fetchedAt.getTime() < ttlSeconds * 1000) return cached;

  let ogp: Ogp;
  try {
    ogp = await fetchEigaOgp(normalizedUrl);
  } catch (error) {
    console.warn(JSON.stringify({ event: "ogp_fetch_failed", url: normalizedUrl.slice(0, 200), error: String(error) }));
    if (cached) return cached;
    throw new ApiError(422, "映画情報を取得できませんでした。映画.com の作品ページの URL か確認してください", "ogp_failed");
  }

  const fetchedAt = new Date(now);
  const [row] = await db
    .insert(movies)
    .values({ id: crypto.randomUUID(), url: normalizedUrl, ...ogp, fetchedAt })
    .onConflictDoUpdate({ target: movies.url, set: { ...ogp, fetchedAt } })
    .returning();
  return row!;
}
