import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { cp, readFile, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { cloudflare } from "@cloudflare/vite-plugin";
import { createBuilder, preview, type PreviewServer } from "vite";
import { baseURL, movie } from "./config";

const project = resolve(import.meta.dirname, "..");
const root = mkdtempSync(join(tmpdir(), "cinehako-e2e-"));
const state = join(root, "state");

// The Workerd process also receives Playwright's group signal. Clean up on Node exit
// even if preview.close() is still waiting for the runtime when the event loop drains.
process.on("exit", () => {
  process.chdir(project);
  rmSync(root, { recursive: true, force: true });
});
const shutdown = Promise.withResolvers<void>();
process.once("SIGTERM", shutdown.resolve);
process.once("SIGINT", shutdown.resolve);

function d1(...args: string[]) {
  execFileSync(process.execPath, [
    join(project, "node_modules/wrangler/bin/wrangler.js"),
    "d1", ...args, "--config", "wrangler.jsonc", "--local", "--persist-to", state,
  ], { cwd: root, stdio: "inherit" });
}

let server: PreviewServer | undefined;
try {
  // Vite copies developer variables into its build for preview, so build only in this clean root.
  await Promise.all([
    ...["src", "public", "migrations", "index.html", "package.json", "tsconfig.json", "vite.config.ts", "wrangler.jsonc"].map(
      (name) => cp(join(project, name), join(root, name), { recursive: true }),
    ),
    symlink(join(project, "node_modules"), join(root, "node_modules"), "junction"),
  ]);
  process.chdir(root);
  // Avoid inherited Cloudflare settings, including named environments and process env bindings.
  for (const key of Object.keys(process.env)) {
    if (/^(CLOUDFLARE_|CF_|WRANGLER_)/.test(key)) delete process.env[key];
  }
  process.env.CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV = "false";
  process.env.WRANGLER_SEND_METRICS = "false";
  process.env.WRANGLER_HIDE_BANNER = "true";
  process.env.WRANGLER_LOG_PATH = join(root, "wrangler.log");

  const builder = await createBuilder({ root });
  await builder.buildApp();

  d1("migrations", "apply", "cinemalog");
  const seed = join(root, "seed.sql");
  await writeFile(seed, `
    INSERT INTO movies (id, url, title, image_url, fetched_at)
    VALUES ('e2e-movie', '${movie.url}', '${movie.title}', '${movie.imageUrl}', ${Date.now()});
  `);
  d1("execute", "cinemalog", "--file", seed);

  const deployConfig = join(root, ".wrangler/deploy/config.json");
  const { configPath } = JSON.parse(await readFile(deployConfig, "utf8")) as { configPath: string };
  const workerConfigPath = resolve(dirname(deployConfig), configPath);
  const workerConfig = JSON.parse(await readFile(workerConfigPath, "utf8"));
  // Bind only the variables supplied by Playwright to this local preview.
  workerConfig.vars = {
    ...workerConfig.vars,
    REGISTRATION_OPEN: process.env.REGISTRATION_OPEN,
    REGISTRATION_CODE: process.env.REGISTRATION_CODE,
  };
  await writeFile(workerConfigPath, JSON.stringify(workerConfig));

  const url = new URL(baseURL);
  server = await preview({
    root,
    configFile: false,
    plugins: [cloudflare({ persistState: { path: state }, remoteBindings: false, inspectorPort: false })],
    preview: { host: url.hostname, port: Number(url.port), strictPort: true },
  });
  await shutdown.promise;
} finally {
  await server?.close();
}
