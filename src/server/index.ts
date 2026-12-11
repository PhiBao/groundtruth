import Fastify, { type FastifyInstance } from "fastify";
import { loadConfig, describeConfig, type Config } from "./config.js";
import { openDb } from "./store/db.js";
import { ticketRepo } from "./store/tickets.js";
import { eventRepo, probeRepo, runRepo } from "./store/runs.js";
import { artifactRepo } from "./store/artifacts.js";
import { createEventLog } from "./events/eventLog.js";
import { createModelProvider } from "./providers/model.js";
import { createBoxliteProvider } from "./providers/boxlite.js";
import { createSandcoveryProvider } from "./providers/sandcovery.js";
import { createToolRegistry } from "./agent/tools/index.js";
import { createBoxTools } from "./agent/tools/box.js";
import { createReproduceTools } from "./agent/tools/reproduce.js";
import { createFindingTools } from "./agent/tools/findings.js";
import { createFixTools } from "./agent/tools/fix.js";
import { RunManager } from "./runs/runManager.js";
import { createReproBox } from "./runs/setup.js";
import { assembleBundle } from "./agent/bundle.js";
import { registerBundleRoutes } from "./routes/bundle.js";
import { registerRunRoutes } from "./routes/runs.js";
import { registerEventRoutes } from "./routes/events.js";
import { registerHealthRoutes } from "./routes/health.js";

export interface Server {
  app: FastifyInstance;
  config: Config;
  manager: RunManager;
}

export async function buildServer(config: Config): Promise<Server> {
  const db = openDb(config.DATABASE_PATH);
  const tickets = ticketRepo(db);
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

  const registry = createToolRegistry([
    ...createBoxTools(),
    ...createReproduceTools(),
    ...createFindingTools(),
    ...createFixTools(),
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
    createBox: async (runId) => {
      const env = await createReproBox({
        runId,
        boxProvider,
        events,
        artifacts,
        fixtureDir: "fixtures/tickets-service",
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
  registerHealthRoutes(app, config);
  registerRunRoutes(app, manager, runs);
  registerEventRoutes(app, events);
  registerBundleRoutes(app, { runs, tickets, artifacts, probes, events });

  // Static SPA (built by Vite) is served in T16.
  app.get("/", async () => ({ name: "Groundtruth", ok: true }));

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
