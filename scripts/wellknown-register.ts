/**
 * Announce Groundtruth in the Wellknown index and prove ownership.
 *
 * Usage:
 *   pnpm tsx scripts/wellknown-register.ts submit https://<public-url>/.well-known/agent-card.json
 *   pnpm tsx scripts/wellknown-register.ts claim <handle> [repo_file|well_known|dns_txt]
 *   pnpm tsx scripts/wellknown-register.ts verify <claimId>
 */
import { createWellknownProvider } from "../src/server/providers/wellknown.js";

try {
  process.loadEnvFile(".env");
} catch {
  // optional
}

const provider = createWellknownProvider({
  baseUrl: process.env.WELLKNOWN_BASE_URL ?? "https://wellknown.network",
  apiKey: process.env.WELLKNOWN_API_KEY,
});

const [mode, arg, method] = process.argv.slice(2);

if (mode === "submit" && arg) {
  const res = await provider.submit(arg);
  console.log(JSON.stringify(res, null, 2));
} else if (mode === "claim" && arg) {
  const res = await provider.requestClaim(arg, (method as "repo_file" | "well_known" | "dns_txt") ?? "repo_file");
  console.log(JSON.stringify(res, null, 2));
} else if (mode === "verify" && arg) {
  const res = await provider.verifyClaim(arg);
  console.log(JSON.stringify(res, null, 2));
} else {
  console.error("usage: submit <cardUrl> | claim <handle> [method] | verify <claimId>");
  process.exit(1);
}
