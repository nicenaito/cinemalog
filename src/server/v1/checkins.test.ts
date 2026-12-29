import { env } from "cloudflare:test";
import { beforeEach, expect, it, vi } from "vitest";
import { clearDatabase, createDb, createSignedInUser, createTestAppToken, createTestCheckin, createTestMovie, createTestUser, eigaHtml } from "../../../test/helpers";
import type { CheckinPage } from "../../shared/types";
import app from "../index";

const db = createDb(env.DB);
const v1 = "/api/v1";
const edit = { theaterName: "シアター", watchedOn: "2026-12-01" };

function request(path: string, headers: Record<string, string>, method = "GET", body?: unknown) {
  return app.request(v1 + path, {
    method,
    headers: body === undefined ? headers : { ...headers, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }, env);
}

async function setupUser() {
  const user = await createTestUser(db);
  const { headers } = await createTestAppToken(db, user.id);
  return { user, headers };
}

async function expectError(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  expect(await response.json()).toMatchObject({ code });
}

beforeEach(async () => {
  await clearDatabase(db);
});

it("チェックインを作成・取得・編集・削除できる", async () => {
  const { user, headers } = await setupUser();
  const movie = await createTestMovie(db, { description: null, imageUrl: null });
  const create = await request("/checkins", headers, "POST", { ...edit, movieUrl: `${movie.url}?ref=app#movie` });
  expect(create.status).toBe(201);
  const checkin = await create.json<{ id: string }>();
  expect(checkin).toMatchObject({
    ...edit,
    user: { id: user.id, displayName: user.displayName },
    movie: { id: movie.id, url: movie.url, title: movie.title, description: null, imageUrl: null },
    rating: null,
    review: "",
    reactions: [],
  });

  const path = `/checkins/${checkin.id}`;
  const detail = await request(path, headers);
  expect(detail.status).toBe(200);
  expect(await detail.json()).toEqual(checkin);

  const patch = await request(path, headers, "PATCH", { ...edit, theaterName: " 劇場2 ", rating: 5, review: " 感想 " });
  expect(patch.status).toBe(200);
  expect(await patch.json()).toMatchObject({ id: checkin.id, theaterName: "劇場2", rating: 5, review: "感想" });

  const removed = await request(path, headers, "DELETE");
  expect(removed.status).toBe(204);
  expect(await removed.text()).toBe("");
  await expectError(await request(path, headers), 404, "not_found");
});

it("他人の編集・削除は禁止され、存在しない対象は 404", async () => {
  const { headers } = await setupUser();
  const other = await createTestUser(db);
  const movie = await createTestMovie(db);
  const row = await createTestCheckin(db, other.id, movie.id);
  const path = `/checkins/${row.id}`;
  await expectError(await request(path, headers, "PATCH", edit), 403, "forbidden");
  await expectError(await request(path, headers, "DELETE"), 403, "forbidden");
  await expectError(await request("/checkins/missing", headers, "PATCH", edit), 404, "not_found");
  await expectError(await request("/checkins/missing", headers, "DELETE"), 404, "not_found");
});

it("鑑賞日の範囲外と壊れたカーソル・クエリを拒否する", async () => {
  const { user, headers } = await setupUser();
  const movie = await createTestMovie(db);
  const row = await createTestCheckin(db, user.id, movie.id);
  await expectError(await request("/checkins", headers, "POST", { ...edit, movieUrl: movie.url, watchedOn: "1899-12-31" }), 400, "invalid_request");
  await expectError(await request(`/checkins/${row.id}`, headers, "PATCH", { ...edit, watchedOn: "9999-12-31" }), 400, "invalid_request");
  for (const query of ["cursor=invalid", "limit=0", "limit=2.5", "limit=51", "userId="]) {
    await expectError(await request(`/checkins?${query}`, headers), 400, "invalid_request");
  }
});

it("同時刻のチェックインを重複・欠落なくページングし、userId で絞り込む", async () => {
  const { user, headers } = await setupUser();
  const other = await createTestUser(db);
  const movie = await createTestMovie(db);
  const createdAt = new Date("2026-12-05T00:00:00Z");
  await createTestCheckin(db, user.id, movie.id, { id: "a", createdAt });
  await createTestCheckin(db, user.id, movie.id, { id: "b", createdAt });
  await createTestCheckin(db, other.id, movie.id, { id: "c", createdAt });

  const first = await request("/checkins?limit=2", headers);
  expect(first.status).toBe(200);
  const page = await first.json<CheckinPage>();
  expect(page.items.map(({ id }) => id)).toEqual(["c", "b"]);
  expect(page.nextCursor).toBeTypeOf("string");
  const second = await request(`/checkins?limit=2&cursor=${encodeURIComponent(page.nextCursor!)}`, headers);
  expect(second.status).toBe(200);
  const remaining = await second.json<CheckinPage>();
  expect(remaining.items.map(({ id }) => id)).toEqual(["a"]);
  expect(remaining.nextCursor).toBeNull();

  const filtered = await (await request(`/checkins?userId=${user.id}`, headers)).json<CheckinPage>();
  expect(filtered.items.map(({ id }) => id)).toEqual(["b", "a"]);
  expect(filtered.nextCursor).toBeNull();
});

it("UTF-8 の絵文字リアクションを冪等に追加し、エンコードされたパスから取り消す", async () => {
  const { user, headers } = await setupUser();
  const movie = await createTestMovie(db);
  const row = await createTestCheckin(db, user.id, movie.id);
  const path = `/checkins/${row.id}/reactions`;
  for (const emoji of ["🎬", "👩🏽‍🚀"]) {
    for (let count = 0; count < 2; count++) {
      const added = await request(path, headers, "POST", { emoji });
      expect(added.status).toBe(200);
      expect(await added.json()).toEqual({ reactions: [{ emoji, count: 1, mine: true }] });
    }
    const deleted = await request(`${path}/${encodeURIComponent(emoji)}`, headers, "DELETE");
    expect(deleted.status).toBe(200);
    expect(await deleted.json()).toEqual({ reactions: [] });
  }
  await expectError(await request(path, headers, "POST", { emoji: "1" }), 400, "invalid_request");
  await expectError(await request(`${path}/abc`, headers, "DELETE"), 400, "invalid_request");
  await expectError(await request("/checkins/missing/reactions", headers, "POST", { emoji: "🎬" }), 404, "not_found");
});

it("プロフィールはチェックイン数を返す", async () => {
  const { headers } = await setupUser();
  const other = await createTestUser(db);
  const movie = await createTestMovie(db);
  await createTestCheckin(db, other.id, movie.id);
  const profile = await request(`/users/${other.id}`, headers);
  expect(profile.status).toBe(200);
  expect(await profile.json()).toEqual({
    id: other.id, displayName: other.displayName, createdAt: other.createdAt.toISOString(), checkinCount: 1,
  });
  await expectError(await request("/users/missing", headers), 404, "not_found");
});

it("映画プレビューは OGP を取得してキャッシュし、取得失敗は 422 にする", async () => {
  const { headers } = await setupUser();
  const url = "https://eiga.com/movie/12345/";
  const fetch = vi.fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(new Response(eigaHtml({ title: "テスト映画 - 映画.com" }), { headers: { "Content-Type": "text/html" } }))
    .mockResolvedValueOnce(new Response(null, { status: 404 }));
  vi.stubGlobal("fetch", fetch);

  const preview = await request("/movies/preview", headers, "POST", { url: url + "?tracking=1#movie" });
  expect(preview.status).toBe(200);
  const movie = await preview.json();
  expect(movie).toEqual({ id: expect.any(String), url, title: "テスト映画", imageUrl: null, description: null });
  const cached = await request("/movies/preview", headers, "POST", { url });
  expect(await cached.json()).toEqual(movie);
  expect(fetch).toHaveBeenCalledTimes(1);
  await expectError(await request("/movies/preview", headers, "POST", { url: "https://elsewhere.example/movie/" }), 400, "invalid_request");
  await expectError(await request("/movies/preview", headers, "POST", { url: url + "missing" }), 422, "ogp_failed");
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("書き込みレート制限を同じユーザーの Web API と共有する", async () => {
  const { user, cookie } = await createSignedInUser(db);
  const { headers } = await createTestAppToken(db, user.id);
  const movie = await createTestMovie(db);
  for (let index = 0; index < 29; index++) {
    expect((await request("/movies/preview", headers, "POST", { url: movie.url })).status).toBe(200);
  }
  const web = await app.request("/api/movies/preview", {
    method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json" }, body: JSON.stringify({ url: movie.url }),
  }, env);
  expect(web.status).toBe(200);
  await expectError(await request("/movies/preview", headers, "POST", { url: movie.url }), 429, "rate_limited");
});
