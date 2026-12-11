import { existsSync } from "node:fs";
import { z } from "zod";
import { fileURLToPath } from "node:url";

/** Absolute path of the repository/app root, independent of the process cwd. */
export const APP_ROOT = fileURLToPath(new URL("../..", import.meta.url));

const EnvSchema = z.object({
  PORT: z.coerce.number().default(3000),
  PUBLIC_BASE_URL: z.string().optional(),
  DATABASE_PATH: z.string().default("./data/groundtruth.db"),
  MODEL_ID: z.string().default("deepseek-ai/DeepSeek-V4-Pro-0813"),
  TOKENFACTORY_API_KEY: z.string().optional(),
  TOKENFACTORY_BASE_URL: z.string().default("https://api.tokenfactory.nebius.com/v1"),
  BOXLITE_API_KEY: z.string().optional(),
  BOXLITE_REST_URL: z.string().default("https://api.boxlite.ai"),
  SANDCOVERY_API_KEY: z.string().optional(),
  SANDCOVERY_BASE_URL: z.string().default("https://www.sandcovery.com"),
  WELLKNOWN_BASE_URL: z.string().default("https://wellknown.network"),
  WELLKNOWN_API_KEY: z.string().optional(),
  RUN_MAX_STEPS: z.coerce.number().default(40),
  RUN_MAX_MINUTES: z.coerce.number().default(12),
  SHOWCASE_RUN_ID: z.string().optional(),
});

export type Config = z.infer<typeof EnvSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  if (existsSync(".env")) {
    try {
      process.loadEnvFile(".env");
    } catch {
      // ignore malformed .env; zod will report missing values
    }
  }
  return EnvSchema.parse(env);
}

/** Safe summary for logs - never includes key values. */
export function describeConfig(c: Config): Record<string, string | number | boolean> {
  return {
    port: c.PORT,
    model: c.MODEL_ID,
    modelKey: Boolean(c.TOKENFACTORY_API_KEY),
    boxKey: Boolean(c.BOXLITE_API_KEY),
    probeKey: Boolean(c.SANDCOVERY_API_KEY),
    db: c.DATABASE_PATH,
  };
}
