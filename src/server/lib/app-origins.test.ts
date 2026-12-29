import { Hono } from "hono";
import { afterEach, expect, it, vi } from "vitest";
import type { Env } from "../env";
import { parseAndroidCertFingerprints, parseIosAppIds, resolveAppRelyingParty } from "./app-origins";

const fingerprint = Array.from({ length: 32 }, (_, index) => index.toString(16).padStart(2, "0")).join(":");
const origin = "android:apk-key-hash:AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8";

afterEach(() => vi.restoreAllMocks());

it("Android 証明書を正規化・重複排除し、不正な値を警告して除外する", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const other = "ff".repeat(32);
  const malformed = ["invalid", "a".repeat(64) + ":", "00:11", "z".repeat(64)];
  const result = parseAndroidCertFingerprints(
    [` ${fingerprint} `, fingerprint.toUpperCase().replaceAll(":", ""), other, "", ...malformed].join(","),
  );
  expect(result).toEqual({
    fingerprints: [fingerprint.toUpperCase(), Array(32).fill("FF").join(":")],
    origins: [origin, "android:apk-key-hash:__________________________________________8"],
  });
  expect(warn.mock.calls).toEqual(malformed.map((value) => [JSON.stringify({ event: "invalid_android_cert_sha256", value })]));
  expect(parseAndroidCertFingerprints(undefined)).toEqual({ fingerprints: [], origins: [] });
});

it("iOS の ID は前後空白と空要素を除く", () => {
  expect(parseIosAppIds(" TEAM.app , ,TEAM.app.dev,")).toEqual(["TEAM.app", "TEAM.app.dev"]);
  expect(parseIosAppIds(undefined)).toEqual([]);
});

it("iOS の ID は空白除去後に重複を除き、最初の出現順を保つ", () => {
  expect(parseIosAppIds("TEAM.app.dev, TEAM.app, TEAM.app.dev , ,TEAM.app")).toEqual(["TEAM.app.dev", "TEAM.app"]);
});

it.each([
  [" rp.example ", "rp.example", "https://rp.example"],
  [undefined, "preview.example", "https://preview.example:8443"],
  ["   ", "preview.example", "https://preview.example:8443"],
])("RP ID 設定 %s から Web・Android の許可オリジンを決める", async (configured, rpID, webOrigin) => {
  const app = new Hono<Env>();
  app.get("/", (c) => c.json(resolveAppRelyingParty(c)));
  const response = await app.request("https://preview.example:8443/", {}, {
    WEBAUTHN_RP_ID: configured,
    ANDROID_CERT_SHA256: fingerprint,
  });
  expect(await response.json()).toEqual({ rpID, origins: [webOrigin, origin] });
});
