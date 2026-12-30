import { env } from "cloudflare:test";
import { expect, it, vi } from "vitest";
import type { Bindings } from "../env";
import app from "../index";

const applePath = "/.well-known/apple-app-site-association";
const androidPath = "/.well-known/assetlinks.json";
const packageName = "com.example.cinehako";
const cert = "ab".repeat(32);
const otherCert = Array(32).fill("cd").join(":");

function request(path: string, bindings: Partial<Bindings>) {
  return app.request(path, { redirect: "manual" }, {
    ...env, IOS_APP_IDS: undefined, ANDROID_PACKAGE_NAME: undefined, ANDROID_CERT_SHA256: undefined, ...bindings,
  });
}

function expectPublicJson(response: Response) {
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toMatch(/^application\/json(?:;|$)/);
  expect(response.headers.get("cache-control")).toBe("public, max-age=300");
  expect(response.headers.get("location")).toBeNull();
  expect(response.headers.get("x-frame-options")).toBe("DENY");
  expect(response.headers.get("strict-transport-security")).toBe("max-age=31536000; includeSubDomains");
}

async function expectNotFound(response: Response) {
  expect(response.status).toBe(404);
  expect(response.headers.get("content-type")).toMatch(/^application\/json(?:;|$)/);
  expect(response.headers.get("location")).toBeNull();
  expect(await response.json()).toEqual({ error: "見つかりませんでした", code: "not_found" });
}

it.each([
  ["TEAM.com.example.cinehako", ["TEAM.com.example.cinehako"]],
  [" TEAM.com.example.cinehako, ,TEAM.com.example.cinehako.dev ", ["TEAM.com.example.cinehako", "TEAM.com.example.cinehako.dev"]],
])("IOS_APP_IDS が設定済みなら AASA を JSON で配信する", async (ids, apps) => {
  const response = await request(applePath, { IOS_APP_IDS: ids });
  expectPublicJson(response);
  expect(await response.json()).toEqual({ webcredentials: { apps } });
});

it.each([undefined, " , "])("IOS_APP_IDS に有効な要素がなければ AASA は 404", async (ids) => {
  await expectNotFound(await request(applePath, { IOS_APP_IDS: ids }));
});

it.each([[cert, ["AB"]], [`${cert}, ${otherCert}`, ["AB", "CD"]]])(
  "証明書の単数・複数設定に対応し、Android の relation 2 種を配信する",
  async (certificates, octets) => {
    const response = await request(androidPath, { ANDROID_PACKAGE_NAME: ` ${packageName} `, ANDROID_CERT_SHA256: certificates });
    expectPublicJson(response);
    expect(await response.json()).toEqual([{
      relation: ["delegate_permission/common.handle_all_urls", "delegate_permission/common.get_login_creds"],
      target: {
        namespace: "android_app",
        package_name: packageName,
        sha256_cert_fingerprints: octets.map((octet) => Array(32).fill(octet).join(":")),
      },
    }]);
  },
);

it.each([[undefined, cert], [" ", cert], [packageName, undefined], [packageName, "invalid"]])(
  "Android のパッケージ名または有効な証明書がなければ 404",
  async (name, certificate) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await expectNotFound(await request(androidPath, { ANDROID_PACKAGE_NAME: name, ANDROID_CERT_SHA256: certificate }));
    } finally {
      warn.mockRestore();
    }
  },
);
