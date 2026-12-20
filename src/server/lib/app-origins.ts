import { isoBase64URL } from "@simplewebauthn/server/helpers";
import type { Context } from "hono";
import type { Env } from "../env";

export function parseAndroidCertFingerprints(raw: string | undefined): { fingerprints: string[]; origins: string[] } {
  const fingerprints = new Set<string>();
  const origins = new Set<string>();

  for (const value of (raw ?? "").split(",").map((part) => part.trim()).filter(Boolean)) {
    if (!/^(?:[0-9a-f]{64}|(?:[0-9a-f]{2}:){31}[0-9a-f]{2})$/i.test(value)) {
      console.warn(JSON.stringify({ event: "invalid_android_cert_sha256", value }));
      continue;
    }

    const octets = value.replaceAll(":", "").toUpperCase().match(/.{2}/g)!;
    fingerprints.add(octets.join(":"));
    const bytes = Uint8Array.from(octets, (octet) => Number.parseInt(octet, 16));
    origins.add(`android:apk-key-hash:${isoBase64URL.fromBuffer(bytes)}`);
  }

  return { fingerprints: [...fingerprints], origins: [...origins] };
}

export function parseIosAppIds(raw: string | undefined): string[] {
  const ids = (raw ?? "").split(",").map((value) => value.trim()).filter(Boolean);
  return [...new Set(ids)];
}

export function resolveAppRelyingParty(c: Context<Env>): { rpID: string; origins: string[] } {
  const { origins } = parseAndroidCertFingerprints(c.env.ANDROID_CERT_SHA256);
  const configuredRpId = c.env.WEBAUTHN_RP_ID?.trim();
  if (configuredRpId) return { rpID: configuredRpId, origins: [`https://${configuredRpId}`, ...origins] };

  const url = new URL(c.req.url);
  return { rpID: url.hostname, origins: [url.origin, ...origins] };
}
