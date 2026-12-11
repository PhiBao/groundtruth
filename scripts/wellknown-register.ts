/**
 * Announce Groundtruth in the Wellknown index and prove ownership.
 *
 * Usage:
 *   pnpm tsx scripts/wellknown-register.ts submit https://<public-url>/.well-known/agent-card.json
 *   pnpm tsx scripts/wellknown-register.ts claim <handle> [well_known_file|dns_txt|repo_file]
 *
 * `claim` requests the proof, publishes the verify line on the app box at
 * /app/data/wellknown-verify.txt (served at /.well-known/wellknown-verify.txt),
 * waits for it to be public, then verifies. Secrets are never printed.
 */
import { createWellknownProvider } from "../src/server/providers/wellknown.js";
import { createBoxliteProvider } from "../src/server/providers/boxlite.js";

try {
  process.loadEnvFile(".env");
} catch {
  // optional
}

const baseUrl = process.env.WELLKNOWN_BASE_URL ?? "https://wellknown.network";
const provider = createWellknownProvider({ baseUrl, apiKey: process.env.WELLKNOWN_API_KEY });
const [mode, arg, method] = process.argv.slice(2);

const redact = (value: unknown, secrets: string[]): string => {
  const TEXT_KEYS = /auth|secret|token|key|plaintext|password/i;
  const walk = (v: unknown, key = ""): unknown => {
    if (typeof v === "string") {
      if (TEXT_KEYS.test(key)) return "[redacted]";
      let out = v;
      for (const s of secrets) if (s) out = out.split(s).join("[redacted]");
      return out;
    }
    if (Array.isArray(v)) return v.map((x) => walk(x));
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, val]) => [k, walk(val, k)]));
    return v;
  };
  return JSON.stringify(walk(value), null, 2);
};

if (mode === "submit" && arg) {
  const res = await provider.submit(arg);
  console.log(redact(res, []));
} else if (mode === "claim" && arg) {
  const claim = await provider.requestClaim(arg, (method as "well_known_file" | "dns_txt" | "repo_file") ?? "well_known_file");
  console.log("claim id:", claim.id);
  console.log("publish this line (public by design):", claim.snippet);
  console.log("verify secret:", `len=${claim.authorization.length} startsWithBearer=${claim.authorization.startsWith("Bearer ")}`);

  const boxProvider = createBoxliteProvider({
    apiKey: process.env.BOXLITE_API_KEY,
    restUrl: process.env.BOXLITE_REST_URL ?? "https://api.boxlite.ai",
  });
  const box = await boxProvider.getBox("groundtruth-app");
  if (!box) throw new Error("groundtruth-app box not found - deploy first");
  const line = claim.snippet.replace(/'/g, "");
  const write = await box.exec("sh", ["-c", `mkdir -p /app/data && printf '%s\\n' '${line}' > /app/data/wellknown-verify.txt && cat /app/data/wellknown-verify.txt`]);
  if (write.exitCode !== 0) throw new Error(`could not publish the proof file: ${write.stderr}`);

  const verifyUrl = `https://${process.env.PUBLIC_HOST ?? "3000-d-4c787857637678455975336d.proxy.boxlite.ai"}/.well-known/wellknown-verify.txt`;
  let published = false;
  for (let i = 0; i < 20; i++) {
    const r = await fetch(verifyUrl).catch(() => null);
    const text = r ? await r.text() : "";
    if (r?.ok && text.includes(claim.snippet.trim())) {
      published = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  if (!published) throw new Error(`proof not reachable at ${verifyUrl}`);
  console.log("proof reachable at", verifyUrl);

  const result = await provider.verifyClaim(claim.id, claim.authorization);
  console.log(redact(result, [claim.authorization]));
} else {
  console.error("usage: submit <cardUrl> | claim <handle> [method]");
  process.exit(1);
}
