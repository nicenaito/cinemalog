import { expect, it, vi } from "vitest";
import { eigaHtml } from "../../../test/helpers";
import { fetchEigaOgp } from "./ogp";

const url = "https://eiga.com/movie/12345/";

it("8 秒のタイムアウトをリダイレクト先でも共用する", async () => {
  const deadline = new AbortController();
  const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(deadline.signal);
  const fetch = vi.fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(new Response(null, { status: 302, headers: { Location: "/movie/12346/" } }))
    .mockImplementationOnce(async (_url, init) => {
      expect(init?.signal).toBe(deadline.signal);
      deadline.abort(new DOMException("Timed out", "TimeoutError"));
      init?.signal?.throwIfAborted();
      throw new Error("タイムアウトが伝わっていません");
    });
  vi.stubGlobal("fetch", fetch);
  try {
    await expect(fetchEigaOgp(url)).rejects.toMatchObject({ name: "TimeoutError" });
    expect(timeout).toHaveBeenCalledExactlyOnceWith(8000);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[0]?.[1]?.signal).toBe(deadline.signal);
  } finally {
    timeout.mockRestore();
  }
});

it("応答ボディの読み取りにもタイムアウトを適用する", async () => {
  const deadline = new AbortController();
  const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(deadline.signal);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(new ReadableStream({
    pull() {
      deadline.abort(new DOMException("Timed out", "TimeoutError"));
    },
  }), { headers: { "Content-Type": "text/html" } })));
  try {
    await expect(fetchEigaOgp(url)).rejects.toMatchObject({ name: "TimeoutError" });
  } finally {
    timeout.mockRestore();
  }
});

it.each([undefined, "16"])("Content-Length が %s でも実際の 1 MiB までを解析する", async (length) => {
  const encoder = new TextEncoder();
  const headers = new Headers({ "Content-Type": "text/html" });
  if (length) headers.set("Content-Length", length);

  const prefix = new Uint8Array(1024 * 1024 + 1).fill(32);
  prefix.set(encoder.encode(eigaHtml({ title: "映画" })));
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(prefix.subarray(0, 128));
      controller.enqueue(prefix.subarray(128));
      controller.enqueue(encoder.encode('<meta property="og:image" content="https://media.eiga.com/late.jpg">'));
      controller.close();
    },
  });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { headers })));
  await expect(fetchEigaOgp(url)).resolves.toEqual({ title: "映画", imageUrl: null, description: null });
});

it.each([
  ["https://eiga.com/poster.jpg", "https://eiga.com/poster.jpg"],
  ["https://media.eiga.com/poster.jpg", "https://media.eiga.com/poster.jpg"],
  ["https://eiga.k-img.com/poster.jpg", "https://eiga.k-img.com/poster.jpg"],
  ["https://posters.example/poster.jpg", null],
  ["http://eiga.com/poster.jpg", null],
  ["https://not-eiga.com/poster.jpg", null],
  ["https://sub.eiga.k-img.com/poster.jpg", null],
  ["https://media.eiga.com:8443/poster.jpg", null],
  ["https://user@media.eiga.com/poster.jpg", null],
])("ポスター URL %s に画像ホストの制限を適用する", async (image, imageUrl) => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(eigaHtml({ title: "映画", image }), {
    headers: { "Content-Type": "text/html" },
  })));
  await expect(fetchEigaOgp(url)).resolves.toMatchObject({ imageUrl });
});
