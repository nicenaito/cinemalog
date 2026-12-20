import { Hono } from "hono";
import type { Env } from "../env";
import { parseAndroidCertFingerprints, parseIosAppIds } from "../lib/app-origins";
import { notFound } from "../lib/http";

export const wellKnownRoutes = new Hono<Env>();

const cacheHeaders = { "Cache-Control": "public, max-age=300" };

wellKnownRoutes.get("/apple-app-site-association", (c) => {
  const apps = parseIosAppIds(c.env.IOS_APP_IDS);
  if (!apps.length) throw notFound();
  return c.json({ webcredentials: { apps } }, 200, cacheHeaders);
});

wellKnownRoutes.get("/assetlinks.json", (c) => {
  const packageName = c.env.ANDROID_PACKAGE_NAME?.trim();
  const { fingerprints } = parseAndroidCertFingerprints(c.env.ANDROID_CERT_SHA256);
  if (!packageName || !fingerprints.length) throw notFound();
  return c.json([{
    relation: ["delegate_permission/common.handle_all_urls", "delegate_permission/common.get_login_creds"],
    target: {
      namespace: "android_app",
      package_name: packageName,
      sha256_cert_fingerprints: fingerprints,
    },
  }], 200, cacheHeaders);
});
