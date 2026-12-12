/**
 * Stop (or remove with --remove) reproduction boxes left behind by runs.
 * The active run's box and the app box are never touched.
 * Usage: pnpm tsx scripts/cleanup-boxes.ts [--remove]
 */
import { openDb } from "../src/server/store/db.js";
import { runRepo } from "../src/server/store/runs.js";
import { createBoxliteProvider } from "../src/server/providers/boxlite.js";

try {
  process.loadEnvFile(".env");
} catch {
  // optional
}

const remove = process.argv.includes("--remove");
const db = openDb(process.env.DATABASE_PATH ?? "./data/groundtruth.db");
const runs = runRepo(db).list();
const provider = createBoxliteProvider({
  apiKey: process.env.BOXLITE_API_KEY,
  restUrl: process.env.BOXLITE_REST_URL ?? "https://api.boxlite.ai",
});

let touched = 0;
for (const run of runs) {
  if (run.status === "running" || run.status === "queued") continue;
  const name = `gt-repro-${run.id}`;
  const box = await provider.getBox(name);
  if (!box) continue;
  if (remove) await box.remove();
  else await box.stop();
  touched++;
  console.log(`${remove ? "removed" : "stopped"} ${name}`);
}
console.log(`done: ${touched} box(es)`);
