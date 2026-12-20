import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Checkin, CheckinPage } from "../../shared/types";
import {
  clearDatabase,
  createDb,
  createSignedInUser,
  createTestCheckin,
  createTestMovie,
  eigaHtml,
} from "../../../test/helpers";
import { checkins, movies } from "../db/schema";
import app from "../index";
import { jstDateString } from "../lib/date";

const db = createDb(env.DB);
let cookie: string;
let userId: string;

const send = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  app.request(
    path,
    {
      method,
      headers: { Cookie: cookie, Origin: "http://localhost", ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    env,
  );

function stubEiga(html: string, init: ResponseInit = {}) {
  const fetchMock = vi.fn().mockImplementation(async () =>
    new Response(html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" }, ...init }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const validInput = {
  theaterName: "新宿バルト9",
  movieUrl: "https://eiga.com/movie/100000/?utm_source=x#top",
  review: "最高",
  rating: 5,
  watchedOn: "2026-12-01",
};

beforeEach(async () => {
  await clearDatabase(db);
  const signedIn = await createSignedInUser(db, "わたし");
  cookie = signedIn.cookie;
  userId = signedIn.user.id;
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("POST /api/checkins", () => {
  it("映画.com の OGP を取得してチェックインを作る", async () => {
    const fetchMock = stubEiga(
      eigaHtml({ title: "ゴジラ-1.0 : 作品情報・キャスト・あらすじ - 映画.com", image: "https://eiga.k-img.com/p.jpg", description: "概要" }),
    );
    const response = await send("POST", "/api/checkins", validInput);
    expect(response.status).toBe(201);
    const body = await response.json<Checkin>();
    expect(body).toMatchObject({
      theaterName: "新宿バルト9",
      rating: 5,
      review: "最高",
      watchedOn: "2026-12-01",
      user: { id: userId, displayName: "わたし" },
      movie: { url: "https://eiga.com/movie/100000/", title: "ゴジラ-1.0", imageUrl: "https://eiga.k-img.com/p.jpg", description: "概要" },
      reactions: [],
    });
    expect(fetchMock).toHaveBeenCalledWith("https://eiga.com/movie/100000/", expect.anything());
  });

  it("キャッシュ期間内の映画は取り直さない", async () => {
    const fetchMock = stubEiga(eigaHtml({ title: "映画" }));
    await send("POST", "/api/checkins", validInput);
    await send("POST", "/api/checkins", validInput);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await db.select().from(movies)).toHaveLength(1);
    expect(await db.select().from(checkins)).toHaveLength(2);
  });

  it.each([
    "http://eiga.com/movie/1/",
    "https://example.com/movie/1/",
    "https://eiga.com.evil.example/movie/1/",
    "https://eiga.com:8443/movie/1/",
    "https://user:pass@eiga.com/movie/1/",
    "not a url",
  ])("映画.com 以外の URL(%s)は取得せず 400", async (movieUrl) => {
    const fetchMock = stubEiga("");
    const response = await send("POST", "/api/checkins", { ...validInput, movieUrl });
    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("映画.com の外へのリダイレクトは追わずに 422", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 302, headers: { Location: "https://evil.example/" } }));
    vi.stubGlobal("fetch", fetchMock);
    const response = await send("POST", "/api/checkins", validInput);
    expect(response.status).toBe(422);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("映画.com 内のリダイレクトは追う", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 301, headers: { Location: "/movie/100000/" } }))
      .mockResolvedValueOnce(new Response(eigaHtml({ title: "映画" }), { headers: { "Content-Type": "text/html" } }));
    vi.stubGlobal("fetch", fetchMock);
    const response = await send("POST", "/api/checkins", validInput);
    expect(response.status).toBe(201);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("https 以外の og:image は捨てる", async () => {
    stubEiga(eigaHtml({ title: "映画", image: "javascript:alert(1)" }));
    const body = await (await send("POST", "/api/checkins", validInput)).json<Checkin>();
    expect(body.movie.imageUrl).toBeNull();
  });

  it("映画.com の「画像なし」画像はポスター無しとして扱う", async () => {
    stubEiga(eigaHtml({ title: "映画", image: "https://media.eiga.com/images/movie/noimg.png" }));
    const body = await (await send("POST", "/api/checkins", validInput)).json<Checkin>();
    expect(body.movie.imageUrl).toBeNull();
  });

  it("未来の鑑賞日は 400", async () => {
    stubEiga(eigaHtml({ title: "映画" }));
    const tomorrow = jstDateString(new Date(Date.now() + 24 * 60 * 60 * 1000));
    const response = await send("POST", "/api/checkins", { ...validInput, watchedOn: tomorrow });
    expect(response.status).toBe(400);
  });

  it.each([0, 6, 3.5])("★%s は 400", async (rating) => {
    stubEiga(eigaHtml({ title: "映画" }));
    expect((await send("POST", "/api/checkins", { ...validInput, rating })).status).toBe(400);
  });

  it("評価と感想は省略できる", async () => {
    stubEiga(eigaHtml({ title: "映画" }));
    const { review: _review, rating: _rating, ...rest } = validInput;
    const response = await send("POST", "/api/checkins", rest);
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ rating: null, review: "" });
  });

  it("未ログインは 401", async () => {
    const response = await app.request("/api/checkins", { method: "POST", body: "{}", headers: { "Content-Type": "application/json" } }, env);
    expect(response.status).toBe(401);
  });
});

describe("GET /api/checkins", () => {
  it("新しい順に並べ、同時刻でも取りこぼさずにページを送る", async () => {
    const movie = await createTestMovie(db);
    const sameTime = new Date("2026-12-10T00:00:00Z");
    const created = [];
    for (let index = 0; index < 5; index++) {
      created.push(await createTestCheckin(db, userId, movie.id, { createdAt: index < 3 ? sameTime : new Date(sameTime.getTime() + index) }));
    }
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const response = await send("GET", `/api/checkins?limit=2${cursor ? `&cursor=${cursor}` : ""}`);
      const page: CheckinPage = await response.json();
      seen.push(...page.items.map((item) => item.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
    expect(seen.slice(0, 2)).toEqual([created[4]!.id, created[3]!.id]);
  });

  it("userId で絞り込める", async () => {
    const movie = await createTestMovie(db);
    const other = await createSignedInUser(db, "other");
    await createTestCheckin(db, userId, movie.id);
    const theirs = await createTestCheckin(db, other.user.id, movie.id);
    const page = await (await send("GET", `/api/checkins?userId=${other.user.id}`)).json<CheckinPage>();
    expect(page.items.map((item) => item.id)).toEqual([theirs.id]);
  });

  it("壊れたカーソルは 400", async () => {
    expect((await send("GET", "/api/checkins?cursor=%%%")).status).toBe(400);
    expect((await send("GET", "/api/checkins?cursor=eyJ4IjoxfQ")).status).toBe(400);
  });
});

describe("PATCH・DELETE /api/checkins/:id", () => {
  it("自分のチェックインを編集できる", async () => {
    const movie = await createTestMovie(db);
    const checkin = await createTestCheckin(db, userId, movie.id);
    const response = await send("PATCH", `/api/checkins/${checkin.id}`, {
      theaterName: "別の劇場",
      review: "書き直し",
      rating: null,
      watchedOn: "2026-11-30",
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ theaterName: "別の劇場", review: "書き直し", rating: null, watchedOn: "2026-11-30" });
  });

  it("他人のチェックインは編集・削除できない", async () => {
    const movie = await createTestMovie(db);
    const other = await createSignedInUser(db, "other");
    const checkin = await createTestCheckin(db, other.user.id, movie.id);
    const patch = await send("PATCH", `/api/checkins/${checkin.id}`, { theaterName: "x", review: "", rating: null, watchedOn: "2026-11-30" });
    expect(patch.status).toBe(403);
    expect((await send("DELETE", `/api/checkins/${checkin.id}`)).status).toBe(403);
    expect(await db.select().from(checkins)).toHaveLength(1);
  });

  it("自分のチェックインを削除するとリアクションも消える", async () => {
    const movie = await createTestMovie(db);
    const checkin = await createTestCheckin(db, userId, movie.id);
    await send("POST", `/api/checkins/${checkin.id}/reactions`, { emoji: "🎬" });
    expect((await send("DELETE", `/api/checkins/${checkin.id}`)).status).toBe(204);
    expect((await send("GET", `/api/checkins/${checkin.id}`)).status).toBe(404);
  });
});

describe("リアクション", () => {
  it("追加・重複・削除と、自分が押したかの集計", async () => {
    const movie = await createTestMovie(db);
    const other = await createSignedInUser(db, "other");
    const checkin = await createTestCheckin(db, other.user.id, movie.id);

    await app.request(
      `/api/checkins/${checkin.id}/reactions`,
      { method: "POST", headers: { Cookie: other.cookie, "Content-Type": "application/json" }, body: JSON.stringify({ emoji: "🔥" }) },
      env,
    );
    await send("POST", `/api/checkins/${checkin.id}/reactions`, { emoji: "🔥" });
    const dup = await send("POST", `/api/checkins/${checkin.id}/reactions`, { emoji: "🔥" });
    expect(await dup.json()).toEqual({ reactions: [{ emoji: "🔥", count: 2, mine: true }] });

    const zwj = await send("POST", `/api/checkins/${checkin.id}/reactions`, { emoji: "👨‍👩‍👧" });
    expect(zwj.status).toBe(200);

    const removed = await send("DELETE", `/api/checkins/${checkin.id}/reactions/${encodeURIComponent("🔥")}`);
    expect(await removed.json()).toEqual({
      reactions: [
        { emoji: "🔥", count: 1, mine: false },
        { emoji: "👨‍👩‍👧", count: 1, mine: true },
      ],
    });

    const timeline = await (await send("GET", "/api/checkins")).json<CheckinPage>();
    expect(timeline.items[0]!.reactions).toHaveLength(2);
  });

  it.each(["1", "#", "abc", "👍👍", ""])("絵文字 1 つ以外(%s)は 400", async (emoji) => {
    const movie = await createTestMovie(db);
    const checkin = await createTestCheckin(db, userId, movie.id);
    expect((await send("POST", `/api/checkins/${checkin.id}/reactions`, { emoji })).status).toBe(400);
  });

  it("存在しないチェックインには 404", async () => {
    expect((await send("POST", "/api/checkins/nope/reactions", { emoji: "👍" })).status).toBe(404);
  });
});

describe("GET /api/users/:id", () => {
  it("プロフィールとチェックイン数を返す", async () => {
    const movie = await createTestMovie(db);
    await createTestCheckin(db, userId, movie.id);
    await createTestCheckin(db, userId, movie.id);
    const response = await send("GET", `/api/users/${userId}`);
    expect(await response.json()).toMatchObject({ id: userId, displayName: "わたし", checkinCount: 2 });
  });
});
