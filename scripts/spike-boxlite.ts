/**
 * T02 spike - proves BoxLite Cloud works end to end:
 * create/start a box, exec, copy a file in, open a public tunnel.
 *
 * The box is intentionally LEFT RUNNING so the printed URL can be opened in a
 * browser. Clean up when done:
 *   pnpm tsx scripts/spike-boxlite.ts --cleanup
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { createBoxliteProvider } from "../src/server/providers/boxlite.js";

process.loadEnvFile(".env");

const NAME = "gt-spike";
const provider = createBoxliteProvider({
  apiKey: process.env.BOXLITE_API_KEY,
  restUrl: process.env.BOXLITE_REST_URL ?? "https://api.boxlite.ai",
});

if (process.argv.includes("--cleanup")) {
  const box = await provider.getBox(NAME);
  if (box) await box.remove();
  console.log("removed", NAME);
  process.exit(0);
}

const box = await provider.createBox({
  name: NAME,
  image: "python:alpine",
  entrypoint: ["python3"],
  cmd: ["-m", "http.server", "8080", "--directory", "/workspace"],
});
console.log("box:", box.id);

const probe = await box.exec("sh", ["-c", "echo groundtruth && uname -a && pwd"]);
console.log("exec exit:", probe.exitCode);
console.log(probe.stdout.trim());
if (probe.exitCode !== 0) throw new Error(probe.stderr);

mkdirSync("/tmp/gt-spike", { recursive: true });
writeFileSync("/tmp/gt-spike/index.html", "<h1>Groundtruth BoxLite spike works</h1>\n");
await box.copyIn("/tmp/gt-spike/index.html", "/workspace/index.html");
const cat = await box.exec("cat", ["/workspace/index.html"]);
console.log("copied file reads back:", cat.stdout.trim());

const url = await box.tunnel(8080);
console.log("OPEN IN BROWSER:", url);
