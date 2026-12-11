/**
 * T03 spike - proves Sandcovery works end to end: create an ephemeral
 * sandbox, run a command, destroy it.
 */
import { createSandcoveryProvider } from "../src/server/providers/sandcovery.js";

process.loadEnvFile(".env");

const provider = createSandcoveryProvider({
  apiKey: process.env.SANDCOVERY_API_KEY,
  baseUrl: process.env.SANDCOVERY_BASE_URL ?? "https://www.sandcovery.com",
});

const sandbox = await provider.createSandbox({ ttlSeconds: 120 });
console.log("sandbox:", sandbox.id, "provider:", sandbox.provider);
try {
  const r = await sandbox.exec("uname -a && echo sandcovery-ok");
  console.log("exit:", r.exitCode);
  console.log(r.stdout.trim());
  if (r.exitCode !== 0) console.log("stderr:", r.stderr);
} finally {
  await sandbox.destroy();
  console.log("destroyed");
}
