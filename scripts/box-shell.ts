/**
 * Ops helper: run a command inside an existing BoxLite box.
 * Usage: pnpm tsx scripts/box-shell.ts <boxName> <cmd> [args...]
 */
import { createBoxliteProvider } from "../src/server/providers/boxlite.js";

try {
  process.loadEnvFile(".env");
} catch {
  // optional
}

const [name, cmd, ...args] = process.argv.slice(2);
if (!name || !cmd) {
  console.error("usage: box-shell <boxName> <cmd> [args...]");
  process.exit(1);
}
const provider = createBoxliteProvider({
  apiKey: process.env.BOXLITE_API_KEY,
  restUrl: process.env.BOXLITE_REST_URL ?? "https://api.boxlite.ai",
});
const box = await provider.getBox(name);
if (!box) {
  console.error("box not found:", name);
  process.exit(1);
}
const r = await box.exec(cmd, args, { timeoutSecs: 300 });
console.log(r.stdout);
if (r.stderr) console.error(r.stderr);
process.exitCode = r.exitCode;
