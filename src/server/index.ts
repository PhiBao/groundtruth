import Fastify, { type FastifyInstance } from "fastify";
import { existsSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { loadConfig, describeConfig, APP_ROOT, type Config } from "./config.js";
import { openDb } from "./store/db.js";
import { ticketRepo } from "./store/tickets.js";
import { SEED_TICKETS } from "./store/seedTickets.js";
import { eventRepo, probeRepo, runRepo } from "./store/runs.js";
import { artifactRepo } from "./store/artifacts.js";
import { createEventLog } from "./events/eventLog.js";
import { createModelProvider } from "./providers/model.js";
import { createBoxliteProvider } from "./providers/boxlite.js";
import { createSandcoveryProvider } from "./providers/sandcovery.js";
import { createWellknownProvider } from "./providers/wellknown.js";
import { createToolRegistry } from "./agent/tools/index.js";
import { createBoxTools } from "./agent/tools/box.js";
import { createReproduceTools } from "./agent/tools/reproduce.js";
import { createFindingTools } from "./agent/tools/findings.js";
import { createFixTools } from "./agent/tools/fix.js";
import { createDiscoveryTools } from "./agent/tools/discovery.js";
import { createProbeTools } from "./agent/tools/probes.js";
import { RunManager } from "./runs/runManager.js";
import { createReproBox } from "./runs/setup.js";
import { assembleBundle } from "./agent/bundle.js";
import { registerBundleRoutes } from "./routes/bundle.js";
import { registerTicketRoutes } from "./routes/tickets.js";
import { registerArtifactRoutes } from "./routes/artifacts.js";
import { registerToolRoutes } from "./routes/tools.js";
import { registerRunRoutes } from "./routes/runs.js";
import { registerEventRoutes } from "./routes/events.js";
import { registerHealthRoutes } from "./routes/health.js";

export interface Server {
  app: FastifyInstance;
  config: Config;
  manager: RunManager;
}

const WEB_ROOT = join(APP_ROOT, "dist/web");

/** Demo services the agent can investigate. Each is a self-contained repo. */
const FIXTURES: Record<string, string> = {
  "tickets-service": join(APP_ROOT, "fixtures/tickets-service"),
  "billing-service": join(APP_ROOT, "fixtures/billing-service"),
};
const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

export async function buildServer(config: Config): Promise<Server> {
  const db = openDb(config.DATABASE_PATH);
  const tickets = ticketRepo(db);
  for (const t of SEED_TICKETS) if (!tickets.get(t.id)) tickets.create(t);
  const runs = runRepo(db);
  const probes = probeRepo(db);
  const artifacts = artifactRepo(db);
  const events = createEventLog(eventRepo(db));

  const model = createModelProvider({
    apiKey: config.TOKENFACTORY_API_KEY,
    baseUrl: config.TOKENFACTORY_BASE_URL,
    modelId: config.MODEL_ID,
  });
  const boxProvider = createBoxliteProvider({
    apiKey: config.BOXLITE_API_KEY,
    restUrl: config.BOXLITE_REST_URL,
  });
  const probeProvider = config.SANDCOVERY_API_KEY
    ? createSandcoveryProvider({ apiKey: config.SANDCOVERY_API_KEY, baseUrl: config.SANDCOVERY_BASE_URL })
    : null;
  const discovery = createWellknownProvider({
    baseUrl: config.WELLKNOWN_BASE_URL,
    apiKey: config.WELLKNOWN_API_KEY,
  });

  const registry = createToolRegistry([
    ...createBoxTools(),
    ...createReproduceTools(),
    ...createFindingTools(),
    ...createFixTools(),
    ...createDiscoveryTools(discovery),
    ...createProbeTools(),
  ]);
  const manager = new RunManager({
    runs,
    tickets,
    events,
    artifacts,
    probes,
    model,
    modelId: config.MODEL_ID,
    registry,
    probeProvider,
    budgets: { maxSteps: config.RUN_MAX_STEPS, maxMinutes: config.RUN_MAX_MINUTES },
    createBox: async (runId, ticket) => {
      const fixtureDir = FIXTURES[ticket.service];
      if (!fixtureDir) throw new Error(`No fixture configured for service ${ticket.service}`);
      const env = await createReproBox({
        runId,
        boxProvider,
        events,
        artifacts,
        fixtureDir,
      });
      return { box: env.box, publicUrl: env.publicUrl };
    },
    assembleProof: async (runId) => {
      const run = runs.get(runId);
      const ticket = run ? tickets.get(run.ticketId) : null;
      if (!run || !ticket) throw new Error(`Cannot assemble bundle for ${runId}`);
      const bundle = assembleBundle({ run, ticket, artifacts, probes, events });
      artifacts.create({
        runId,
        kind: "bundle",
        name: "proof-bundle.json",
        content: JSON.stringify(bundle, null, 2),
        meta: { attestation: bundle.attestation },
      });
      events.append(runId, "artifact", { kind: "bundle", attestation: bundle.attestation });
    },
  });

  const app = Fastify({ logger: false });
  manager.recoverOrphans();
  app.addHook("onSend", async (_req, reply, payload) => {
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("Referrer-Policy", "strict-origin-when-cross-origin");
    reply.header("X-Frame-Options", "DENY");
    reply.header("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    reply.header(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
    );
    return payload;
  });
  registerHealthRoutes(app, config);
  registerRunRoutes(app, manager, runs);
  registerEventRoutes(app, events);
  registerBundleRoutes(app, { runs, tickets, artifacts, probes, events });
  registerTicketRoutes(app, tickets);
  registerArtifactRoutes(app, artifacts, runs);
  registerToolRoutes(app, discovery, config);

  // Public, non-secret runtime configuration for the SPA.
  app.get("/api/config", async () => ({
    showcaseRunId: config.SHOWCASE_RUN_ID ?? null,
    serviceScope: "tickets-service",
  }));

  // Static SPA (built by Vite).
  if (existsSync(WEB_ROOT)) {
    app.get("/*", async (req, reply) => {
      const wildcard = (req.params as { "*": string })["*"] ?? "";
      if (wildcard.startsWith("api/")) return reply.code(404).send({ error: "not found" });
      const clean = normalize(wildcard).replace(/^(\.\.(\/|\\|$))+/, "");
      let file = join(WEB_ROOT, clean);
      if (!clean || !existsSync(file) || statSync(file).isDirectory()) file = join(WEB_ROOT, "index.html");
      const content = await readFile(file);
      return reply.type(MIME[extname(file)] ?? "application/octet-stream").send(content);
    });
  } else {
    app.get("/", async () => ({ name: "Groundtruth", ok: true, web: "not built - run pnpm build" }));
  }

  return { app, config, manager };
}

const isMain = process.argv[1]?.endsWith("index.ts");
if (isMain) {
  const config = loadConfig();
  const { app } = await buildServer(config);
  console.log("config:", describeConfig(config));
  await app.listen({ port: config.PORT, host: "0.0.0.0" });
  console.log(`groundtruth listening on :${config.PORT}`);
}
