import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import type { AppDb } from "../types";
import { movies } from "../db/schema";

type OgpData = {
  title: string;
  imageUrl: string | null;
  description: string | null;
};

const MAX_FIELD_LENGTH = 500;

class MetaCollector {
  data: Partial<Record<"title" | "imageUrl" | "description", string>> = {};

  element(element: Element) {
    const property = element.getAttribute("property") ?? element.getAttribute("name");
    const content = element.getAttribute("content");
    if (!property || !content) return;
    if (property === "og:title") this.data.title = content;
    if (property === "og:image") this.data.imageUrl = content;
    if (property === "og:description" || property === "description") this.data.description = content;
  }
}

export async function getOrFetchMovie(db: AppDb, inputUrl: string, ttlSeconds: number): Promise<typeof movies.$inferSelect> {
  const url = normalizeEigaUrl(inputUrl);
  const cached = await db.select().from(movies).where(eq(movies.url, url)).get();
  const now = Date.now();
  if (cached && now - cached.fetchedAt.getTime() < ttlSeconds * 1000) return cached;

  let ogp: OgpData;
  try {
    ogp = await fetchEigaOgp(url);
  } catch (error) {
    // 再取得失敗時は古いキャッシュで継続（チェックイン本体を失敗させない）
    if (cached) return cached;
    throw new HTTPException(422, { message: "映画情報を取得できませんでした。URLを確認してください" });
  }

  const row = {
    id: cached?.id ?? crypto.randomUUID(),
    url,
    title: ogp.title,
    imageUrl: ogp.imageUrl,
    description: ogp.description,
    source: "eiga.com",
    fetchedAt: new Date(now)
  };

  await db.insert(movies).values(row).onConflictDoUpdate({
    target: movies.url,
    set: {
      title: row.title,
      imageUrl: row.imageUrl,
      description: row.description,
      fetchedAt: row.fetchedAt
    }
  });

  return (await db.select().from(movies).where(eq(movies.url, url)).get())!;
}

export function normalizeEigaUrl(input: string) {
  const url = new URL(input);
  if (url.protocol !== "https:" || url.port !== "" || url.username || url.password) {
    throw new HTTPException(400, { message: "映画.comのURLを入力してください" });
  }
  if (url.hostname !== "eiga.com" && !url.hostname.endsWith(".eiga.com")) {
    throw new HTTPException(400, { message: "映画.comのURLを入力してください" });
  }
  url.hash = "";
  url.search = "";
  return url.toString();
}

async function fetchEigaOgp(url: string): Promise<OgpData> {
  // redirect: manual でSSRF起点のリダイレクト追跡を遮断（3xxはokにならず失敗扱い）
  const response = await fetch(url, { redirect: "manual", headers: { "user-agent": "CinemalogBot/0.1" } });
  if (!response.ok) throw new Error(`OGP fetch failed: ${response.status}`);
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("text/html")) throw new Error(`OGP fetch returned non-HTML: ${contentType}`);
  const collector = new MetaCollector();
  await new HTMLRewriter().on("meta", collector).transform(response).arrayBuffer();
  return {
    title: (collector.data.title ?? "Untitled movie").slice(0, MAX_FIELD_LENGTH),
    imageUrl: collector.data.imageUrl?.slice(0, MAX_FIELD_LENGTH) ?? null,
    description: collector.data.description?.slice(0, MAX_FIELD_LENGTH) ?? null
  };
}
