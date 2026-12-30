import { env } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";
import { createDb, createSignedInUser, createTestAppToken, createTestMovie } from "../../test/helpers";
import app from "./index";

const publicHost = "cinehako.example";

describe("HTTPS と静的配信", () => {
  it.each([
    ["GET", "/checkins/%E6%98%A0%E7%94%BB?view=list&next=%2F"],
    ["GET", "/.well-known/apple-app-site-association?version=1"],
    ["HEAD", "/.well-known/assetlinks.json?version=1"],
  ])("%s %s のパスとクエリを保って HTTPS に転送する", async (method, path) => {
    const response = await app.request(`http://${publicHost}${path}`, { method }, env);
    expect(response.status).toBe(301);
    expect(response.headers.get("location")).toBe(`https://${publicHost}${path}`);
  });

  it.each([
    ["GET", "/api"],
    ["GET", "/api/health"],
    ["POST", "/api/v1/auth/login/options"],
    ["POST", "/login"],
  ])("HTTP の %s %s は 403", async (method, path) => {
    const response = await app.request(`http://${publicHost}${path}`, { method }, env);
    expect(response.status).toBe(403);
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ code: "https_required" });
  });

  it.each(["http://localhost", "https://localhost", "http://app.localhost", "http://127.0.0.1", "http://[::1]"])(
    "%s では API に直接アクセスできる", async (origin) => {
      const response = await app.request(`${origin}/api/health`, {}, env);
      expect(response.status).toBe(200);
      expect(response.headers.get("strict-transport-security")).toBe("max-age=31536000; includeSubDomains");
      expect(await response.json()).toEqual({ ok: true });
    },
  );

  it("画面のリクエストを ASSETS に渡し、API とアプリ連携パスは JSON を返す", async () => {
    const fetch = vi.fn<Fetcher["fetch"]>().mockImplementation(async () => new Response("SPA", {
      headers: { "content-type": "text/html" },
    }));
    const bindings = { ...env, ASSETS: { fetch, connect: vi.fn<Fetcher["connect"]>() } };
    const screen = new Request(`https://${publicHost}/checkins/deep?view=all`);
    expect(await (await app.fetch(screen, bindings)).text()).toBe("SPA");
    expect(fetch).toHaveBeenCalledExactlyOnceWith(screen);

    const { cookie } = await createSignedInUser(createDb(env.DB));
    for (const path of ["/api/nope", "/.well-known/nope"]) {
      const response = await app.request(path, { headers: { Cookie: cookie } }, bindings);
      expect(response.status).toBe(404);
      expect(await response.json()).toMatchObject({ code: "not_found" });
    }
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe.each(["/api", "/api/v1"])("%s のボディ上限", (base) => {
  const maxBytes = 64 * 1024;

  it.each(["Content-Length", "stream"])("上限を超える %s のボディは 413", async (kind) => {
    const headers = new Headers({ "Content-Type": "application/json" });
    let body: BodyInit;
    if (kind === "Content-Length") {
      body = " ".repeat(maxBytes + 1);
      headers.set("Content-Length", String(body.length));
    } else {
      body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(maxBytes));
          controller.enqueue(Uint8Array.of(32));
          controller.close();
        },
      });
    }
    const request = new Request(`http://localhost${base}/auth/login/options`, { method: "POST", headers, body });
    if (kind === "stream") expect(request.headers.has("content-length")).toBe(false);
    const response = await app.fetch(request, env);
    expect(response.status).toBe(413);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ code: "payload_too_large" });
  });

  it("64 KiB 以内の最大長の感想を投稿できる", async () => {
    const db = createDb(env.DB);
    const { user, cookie } = await createSignedInUser(db);
    const auth = base === "/api" ? { Cookie: cookie } : (await createTestAppToken(db, user.id)).headers;
    const movie = await createTestMovie(db, { url: `https://eiga.com/movie/${crypto.randomUUID()}/` });
    const review = "映".repeat(2000);
    const response = await app.request(`${base}/checkins`, {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ movieUrl: movie.url, theaterName: "劇場", watchedOn: "2026-12-01", review }),
    }, env);
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ review });
  });
});

it.each(["/api", "/api/v1"])("%s は D1 エラーのログに SQL と値を残さない", async (base) => {
  const fail = async () => { throw new Error("D1_ERROR: database unavailable"); };
  const statement = { bind: () => statement, run: fail, all: fail, raw: fail, first: fail };
  const DB = { prepare: () => statement } as unknown as D1Database;
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const response = await app.request(`${base}/auth/login/options`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    }, { ...env, DB });
    expect(response.status).toBe(500);
    expect(log).toHaveBeenCalledOnce();
    expect(JSON.parse(log.mock.calls[0]![0])).toMatchObject({
      event: "unhandled_error",
      error: "DrizzleQueryError: D1_ERROR: database unavailable",
    });
  } finally {
    log.mockRestore();
  }
});
