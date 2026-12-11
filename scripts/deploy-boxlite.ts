/**
 * T21 - deploy Groundtruth into a BoxLite box and expose it on a public URL.
 * Re-runnable: reuses the named box, reinstalls, rebuilds and restarts the app.
 *
 * Usage: pnpm tsx scripts/deploy-boxlite.ts
 */
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBoxliteProvider } from "../src/server/providers/boxlite.js";
import { loadConfig } from "../src/server/config.js";

try {
  process.loadEnvFile(".env");
} catch {
  // optional
}

const NAME = "groundtruth-app";
const PORT = 3000;
const EXCLUDED = new Set(["node_modules", ".git", "data", "dist", ".env", ".env.local", "coverage"]);
const config = loadConfig();

const provider = createBoxliteProvider({
  apiKey: process.env.BOXLITE_API_KEY,
  restUrl: process.env.BOXLITE_REST_URL ?? "https://api.boxlite.ai",
});

if (process.argv.includes("--recreate")) {
  const existing = await provider.getBox(NAME);
  if (existing) {
    await existing.remove();
    console.log("removed previous box", NAME);
  }
}

const box = await provider.createBox({ name: NAME, image: "node:22-bookworm-slim" });
console.log("box:", box.id);

// The BoxLite native client needs system TLS roots; the slim image has none.
const certs = await box.exec("sh", [
  "-c",
  "if [ ! -f /etc/ssl/certs/ca-certificates.crt ]; then apt-get update -qq && apt-get install -y -qq ca-certificates; fi; ls /etc/ssl/certs/ca-certificates.crt",
]);
if (certs.exitCode !== 0) throw new Error("could not install CA certificates in the app box");

const staged = mkdtempSync(join(tmpdir(), "gt-app-"));
try {
  cpSync(".", staged, {
    recursive: true,
    filter: (src) => !EXCLUDED.has(src.split("/").pop() ?? ""),
  });
  // copyIn nests into an existing directory, so start from a clean /app and
  // carry the SQLite database across redeploys.
  await box.exec("sh", ["-c", "if [ -d /app/data ]; then rm -rf /root/data-backup && mv /app/data /root/data-backup; fi; rm -rf /app"]);
  await box.copyIn(staged, "/app");
  await box.exec("sh", ["-c", "if [ -d /root/data-backup ]; then mv /root/data-backup /app/data; fi; ls /app | head"]);
} finally {
  rmSync(staged, { recursive: true, force: true });
}

const install = await box.exec("sh", ["-c", "cd /app && npm install --no-audit --no-fund && npm run build"], { timeoutSecs: 600 });
console.log("install/build exit:", install.exitCode);
if (install.exitCode !== 0) {
  console.error(install.stdout.slice(-2000));
  console.error(install.stderr.slice(-2000));
  throw new Error("install/build failed in the box");
}
// The build must have emitted the SPA entry; retry once rather than shipping a broken deploy.
const built = await box.exec("sh", ["-c", "test -f /app/dist/web/index.html && echo ok || (cd /app && npm run build >/dev/null 2>&1; test -f /app/dist/web/index.html && echo ok || echo missing)"]);
if (!built.stdout.includes("ok")) throw new Error("dist/web/index.html missing after build");

const KILL_APP = `for p in /proc/[0-9]*; do cmd=$(tr '\\0' ' ' < "$p/cmdline" 2>/dev/null) || continue; case "$cmd" in *src/server/inde[x].ts*) kill -9 "\${p#/proc/}" 2>/dev/null && echo "killed \${p#/proc/}";; esac; done; sleep 1`;
await box.exec("sh", ["-c", KILL_APP]);

const env: Record<string, string> = {
  PORT: String(PORT),
  DATABASE_PATH: "/app/data/groundtruth.db",
  MODEL_ID: config.MODEL_ID,
  TOKENFACTORY_BASE_URL: config.TOKENFACTORY_BASE_URL,
  BOXLITE_REST_URL: config.BOXLITE_REST_URL,
  SANDCOVERY_BASE_URL: config.SANDCOVERY_BASE_URL,
  WELLKNOWN_BASE_URL: config.WELLKNOWN_BASE_URL,
  RUN_MAX_STEPS: String(config.RUN_MAX_STEPS),
  RUN_MAX_MINUTES: String(config.RUN_MAX_MINUTES),
};
if (config.SHOWCASE_RUN_ID) env.SHOWCASE_RUN_ID = config.SHOWCASE_RUN_ID;
for (const key of ["TOKENFACTORY_API_KEY", "BOXLITE_API_KEY", "SANDCOVERY_API_KEY", "WELLKNOWN_API_KEY"] as const) {
  const value = process.env[key];
  if (value) env[key] = value;
}

const start = await box.exec("sh", ["-c", "cd /app && mkdir -p data && nohup npm start > /tmp/groundtruth.log 2>&1 & sleep 3; tail -5 /tmp/groundtruth.log"], { env });
console.log(start.stdout.slice(-1000));

const url = await box.tunnel(PORT);
console.log("GROUNDTRUTH_URL:", url);

const res = await fetch(url);
const text = await res.text();
console.log("public URL status:", res.status, "contains Groundtruth:", text.includes("Groundtruth"));
