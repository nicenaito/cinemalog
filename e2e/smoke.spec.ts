import { expect, test as base, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { baseURL, movie } from "./config";

const phone = { viewport: { width: 390, height: 844 }, colorScheme: "dark" } as const;
const desktop = {
  viewport: { width: 1280, height: 800 },
  colorScheme: "light",
  storageState: {
    cookies: [],
    origins: [{ origin: baseURL, localStorage: [{ name: "cinehako-theme", value: "light" }] }],
  },
} satisfies Parameters<typeof base.use>[0];

type BrowserChecks = {
  violations: { directive: string; blockedURI: string }[];
  observe: (context: BrowserContext) => Promise<void>;
};

const test = base.extend<{ browserChecks: BrowserChecks }>({
  browserChecks: [async ({ context }, use) => {
    const violations: BrowserChecks["violations"] = [];
    const errors: string[] = [];
    const externalRequests: string[] = [];
    const observe = async (context: BrowserContext) => {
      // Use a binding so events from documents already navigated away from are retained.
      await context.exposeBinding("__e2eReportCsp", (_source, violation: BrowserChecks["violations"][number]) => {
        violations.push(violation);
      });
      await context.addInitScript(() => {
        const browser = window as typeof window & {
          __e2eReportCsp?: (entry: BrowserChecks["violations"][number]) => Promise<void>;
        };
        document.addEventListener("securitypolicyviolation", ({ effectiveDirective, blockedURI }) => {
          void browser.__e2eReportCsp?.({ directive: effectiveDirective, blockedURI });
        });
      });
      context.on("weberror", (event) => errors.push(event.error().message));
      await context.route("**/*", async (route) => {
        const url = new URL(route.request().url());
        if (url.origin === baseURL) return route.continue();

        externalRequests.push(url.origin);
        await route.abort();
      });
    };

    await observe(context);
    await use({ violations, observe });

    // HTTP errors such as an anonymous GET /api/me are not browser exceptions.
    expect.soft(violations, "CSP 違反").toEqual([]);
    expect.soft(errors, "未処理のブラウザー例外").toEqual([]);
    expect.soft(externalRequests, "外部へのブラウザー通信").toEqual([]);
  }, { auto: true }],
});

async function register(page: Page, name: string) {
  await page.context().credentials.install();
  const response = await page.goto("/login");
  expect(response?.headers()["content-security-policy"]).toContain("default-src 'none'");
  await page.getByRole("button", { name: "新規登録", exact: true }).click();
  await page.getByRole("textbox", { name: "表示名" }).fill(name);
  await page.getByRole("button", { name: "パスキーを作成して登録" }).click();
  await expect(page.getByRole("heading", { name: "タイムライン" })).toBeVisible();
}

async function login(page: Page) {
  await page.getByRole("button", { name: "パスキーでログイン" }).click();
  await expect(page.getByRole("heading", { name: "タイムライン" })).toBeVisible();
}

async function openSettings(page: Page) {
  await page.getByRole("button", { name: "アカウントメニュー" }).click();
  await page.getByRole("menuitem", { name: "設定" }).click();
  await expect(page.getByRole("heading", { name: "設定", exact: true })).toBeVisible();
}

async function expectPoster(container: Locator) {
  const poster = container.locator(`img[src="${movie.imageUrl}"]`);
  await expect(poster).toBeVisible();
  await expect(poster).toHaveJSProperty("naturalWidth", 80);
}

async function mockPoster(page: Page) {
  await page.route(movie.imageUrl, (route) => route.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="120"><rect width="80" height="120" fill="navy"/></svg>',
  }));
}

test.describe("スマホ幅・ダーク", () => {
  test.use(phone);

  // 4 auth POSTs: registration and login each have options and verify.
  test("新規登録から投稿・アカウントの管理を経て退会する", async ({ page, context }) => {
    const displayName = "E2E 鑑賞者";
    const updatedName = "E2E 鑑賞者 改";
    const theater = "E2E シアター";
    const review = "E2E の感想";
    const updatedReview = "E2E の編集済みの感想";

    await mockPoster(page);

    await test.step("新規登録と作品 URL でのチェックイン", async () => {
      await register(page, displayName);
      await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
      await page.getByRole("link", { name: "チェックイン", exact: true }).click();
      const url = page.getByRole("textbox", { name: /作品ページ URL/ });
      await url.fill(movie.url);
      await url.press("Tab");
      await expect(page.getByText(movie.title, { exact: true })).toBeVisible();
      await expectPoster(page.getByRole("main"));

      await page.getByRole("textbox", { name: /映画館/ }).fill(theater);
      await page.getByRole("radio", { name: "★4", exact: true }).click();
      await page.getByRole("textbox", { name: /感想/ }).fill(review);
      await page.getByRole("button", { name: "チェックインする", exact: true }).click();
      await expect(page).toHaveURL(`${baseURL}/`);
    });

    const card = page.getByRole("article").filter({ hasText: movie.title });
    await test.step("タイムラインでリアクションを追加し、取り消す", async () => {
      await expect(card.getByText(review, { exact: true })).toBeVisible();
      await expectPoster(card);
      await card.getByRole("button", { name: "リアクションを追加" }).click();
      const [added] = await Promise.all([
        page.waitForResponse((res) => new URL(res.url()).pathname.endsWith("/reactions") && res.request().method() === "POST"),
        page.getByRole("button", { name: "🎬 でリアクション" }).click(),
      ]);
      expect(added.ok()).toBe(true);
      const reaction = card.getByRole("button", { name: /^🎬 1 件/, pressed: true });
      await expect(reaction).toBeVisible();
      const [removed] = await Promise.all([
        page.waitForResponse((res) => new URL(res.url()).pathname.includes("/reactions/") && res.request().method() === "DELETE"),
        reaction.click(),
      ]);
      expect(removed.ok()).toBe(true);
      await expect(reaction).toHaveCount(0);
    });

    await test.step("詳細で編集し、自分のハコで棚と一覧を切り替える", async () => {
      const detail = page.getByRole("heading", { name: movie.title, level: 1 });
      await card.getByRole("link", { name: movie.title }).click();
      await expect(detail).toBeVisible();
      await card.getByRole("button", { name: "チェックインの操作" }).click();
      await page.getByRole("menuitem", { name: "編集" }).click();
      const reviewInput = page.getByRole("textbox", { name: /感想/ });
      await expect(reviewInput).toHaveValue(review);
      await reviewInput.fill(updatedReview);
      await page.getByRole("button", { name: "保存する" }).click();
      await expect(detail).toBeVisible();
      await expect(card.getByText(updatedReview, { exact: true })).toBeVisible();

      await page.getByRole("link", { name: "自分のハコ", exact: true }).click();
      await expect(page.getByRole("heading", { name: `${displayName}のハコ` })).toBeVisible();
      await expect(page.getByRole("button", { name: "棚", pressed: true })).toBeVisible();
      await expect(page.getByRole("listitem").getByRole("link", { name: new RegExp(movie.title) })).toBeVisible();
      await page.getByRole("button", { name: "一覧", exact: true }).click();
      await expect(page.getByRole("button", { name: "一覧", pressed: true })).toBeVisible();
      await expect(card.getByText(updatedReview, { exact: true })).toBeVisible();
    });

    await test.step("表示名を変更し、追加したパスキーを削除する", async () => {
      await openSettings(page);
      await page.getByRole("textbox", { name: "表示名" }).fill(updatedName);
      await page.getByRole("button", { name: "保存", exact: true }).click();
      const toast = page.getByText("表示名を変更しました");
      await expect(toast).toBeVisible();
      // Wait until the notification has stopped moving; it must not cover the header controls.
      await toast.click({ trial: true });
      await page.getByRole("button", { name: "アカウントメニュー" }).click({ trial: true, timeout: 1_000 });
      await expect(toast).toBeVisible();
      const me = await page.request.get("/api/me");
      expect(me.ok()).toBe(true);
      expect((await me.json()).displayName).toBe(updatedName);

      const deletePasskey = page.getByRole("button", { name: /を削除$/ });
      await expect(deletePasskey).toHaveCount(1);
      const [original] = await context.credentials.get();
      if (!original) throw new Error("登録した仮想パスキーが見つかりません");
      // Switch to an empty authenticator so the existing key in excludeCredentials is absent.
      await context.credentials.delete(original.id);
      await page.getByRole("button", { name: "パスキーを追加" }).click();
      await expect(deletePasskey).toHaveCount(2);
      const [added] = await context.credentials.get();
      if (!added) throw new Error("追加した仮想パスキーが見つかりません");

      await deletePasskey.last().click();
      const [removed] = await Promise.all([
        page.waitForResponse((response) => new URL(response.url()).pathname === `/api/me/passkeys/${added.id}` &&
          response.request().method() === "DELETE"),
        page.getByRole("alertdialog").getByRole("button", { name: "削除する" }).click(),
      ]);
      expect(removed.status()).toBe(204);
      await expect(deletePasskey).toHaveCount(1);
      await expect(deletePasskey).toBeDisabled();
      // Leave the second authenticator and return to the one used to sign up.
      await context.credentials.delete(added.id);
      await context.credentials.create(original.rpId, original);
    });

    await test.step("メニューからログアウトし、パスキーでログインする", async () => {
      await page.getByRole("button", { name: "アカウントメニュー" }).click();
      await page.getByRole("menuitem", { name: "ログアウト", exact: true }).click();
      await expect(page).toHaveURL(`${baseURL}/login`);
      expect((await page.request.get("/api/me")).status()).toBe(401);
      await login(page);
    });

    await test.step("投稿を削除して退会する", async () => {
      await card.getByRole("button", { name: "チェックインの操作" }).click();
      await page.getByRole("menuitem", { name: "削除", exact: true }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "削除する" }).click();
      await expect(page.getByText(/まだチェックインがありません/)).toBeVisible();

      await openSettings(page);
      await page.getByRole("button", { name: "退会する", exact: true }).click();
      const dialog = page.getByRole("alertdialog", { name: "退会しますか？" });
      await dialog.getByRole("textbox", { name: /「退会」と入力/ }).fill("退会");
      await dialog.getByRole("button", { name: "退会する" }).click();
      await expect(page).toHaveURL(`${baseURL}/login`);
      expect((await page.request.get("/api/me")).status()).toBe(401);
    });
  });
});

test.describe("PC 幅・ライト", () => {
  test.use(desktop);

  // 6 auth POSTs: registration, login in the second browser, and login after revocation.
  test("別ブラウザーのセッションも失効し、パスキーで再ログインできる", async ({ page, playwright, browserChecks }) => {
    await mockPoster(page);
    await register(page, "E2E 複数端末");
    await expect(page.locator("html")).toHaveCSS("color-scheme", "light");
    const [passkey] = await page.context().credentials.get();
    if (!passkey) throw new Error("登録した仮想パスキーが見つかりません");

    const otherBrowser = await playwright.chromium.launch();
    try {
      const other = await otherBrowser.newContext({ ...phone, baseURL, serviceWorkers: "block" });
      await browserChecks.observe(other);
      await other.credentials.install();
      // Simulate a synchronized passkey without sharing either browser's session cookies.
      await other.credentials.create(passkey.rpId, passkey);
      const otherPage = await other.newPage();
      await mockPoster(otherPage);
      await otherPage.goto("/login");
      expect((await otherPage.request.get("/api/me")).status()).toBe(401);
      await login(otherPage);

      const firstMe = await page.request.get("/api/me");
      const secondMe = await otherPage.request.get("/api/me");
      expect(firstMe.status()).toBe(200);
      expect(secondMe.status()).toBe(200);
      expect((await secondMe.json()).id).toBe((await firstMe.json()).id);

      // Revoke on the phone-sized page, whose authenticator also has the latest signature counter.
      await openSettings(otherPage);
      await otherPage.getByRole("button", { name: "すべての端末からログアウト", exact: true }).click();
      await otherPage.getByRole("alertdialog").getByRole("button", { name: "ログアウトする" }).click();
      await expect(otherPage).toHaveURL(`${baseURL}/login`);
      const toast = otherPage.getByText("すべての端末からログアウトしました");
      await toast.click({ trial: true });
      await otherPage.getByRole("button", { name: "新規登録", exact: true }).click({ trial: true, timeout: 1_000 });
      await expect(toast).toBeVisible();
      expect((await otherPage.request.get("/api/me")).status()).toBe(401);
      expect((await page.request.get("/api/me")).status()).toBe(401);

      // The notification must not follow the user back under the header after a quick login.
      await login(otherPage);
      await otherPage.getByRole("button", { name: "アカウントメニュー" }).click({ trial: true, timeout: 1_000 });
      expect((await otherPage.request.get("/api/me")).status()).toBe(200);
      expect((await page.request.get("/api/me")).status()).toBe(401);
    } finally {
      await otherBrowser.close();
    }
  });
});

test("インラインスクリプトを CSP が遮断し、違反を記録する", async ({ page, browserChecks }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "パスキーでログイン" }).waitFor();
  await page.evaluate(() => {
    const script = document.createElement("script");
    script.textContent = "document.documentElement.dataset.cspProbe = 'executed'";
    document.head.appendChild(script);
  });
  await expect.poll(() => browserChecks.violations).toEqual([{ directive: "script-src-elem", blockedURI: "inline" }]);
  await expect(page.locator("html")).not.toHaveAttribute("data-csp-probe");
  browserChecks.violations.pop(); // The teardown still checks for any other violations.
});
