import { describe, expect, it } from "vitest";
import { openDb } from "../store/db.js";
import { eventRepo, probeRepo, runRepo } from "../store/runs.js";
import { artifactRepo } from "../store/artifacts.js";
import { ticketRepo } from "../store/tickets.js";
import { createEventLog } from "../events/eventLog.js";
import { createBoxliteProvider } from "../providers/boxlite.js";
import { createReproBox } from "./setup.js";

try {
  process.loadEnvFile(".env");
} catch {
  // no .env: the suite is skipped below
}

const enabled = process.env.RUN_E2E === "1" && Boolean(process.env.BOXLITE_API_KEY);

describe.skipIf(!enabled)("SETUP stage (e2e, real BoxLite)", () => {
  it("boots a box, installs the fixture and proves the baseline suite", async () => {
    const db = openDb(":memory:");
    ticketRepo(db).create({ id: "SUP-1", title: "Bug", body: "breaks" });
    runRepo(db).create({ id: "run_e2e", ticketId: "SUP-1", model: "m" });
    const events = createEventLog(eventRepo(db));
    const artifacts = artifactRepo(db);

    const env = await createReproBox({
      runId: "run_e2e",
      boxProvider: createBoxliteProvider({ apiKey: process.env.BOXLITE_API_KEY, restUrl: process.env.BOXLITE_REST_URL ?? "https://api.boxlite.ai" }),
      events,
      artifacts,
      fixtureDir: `${process.cwd()}/fixtures/tickets-service`,
    });

    try {
      const types = events.list("run_e2e").map((e) => e.type);
      expect(types).toContain("box_ready");
      const baseline = artifacts.latest("run_e2e", "log");
      expect(baseline?.name).toBe("baseline-tests.log");
      expect(baseline?.content).toContain("# pass 2");
      expect(env.box.id).toBeTruthy();
    } finally {
      await env.box.remove();
    }
  }, 300_000);
});
