import { describe, expect, it } from "vitest";
import { openDb } from "../../store/db.js";
import { eventRepo, probeRepo, runRepo } from "../../store/runs.js";
import { artifactRepo } from "../../store/artifacts.js";
import { ticketRepo } from "../../store/tickets.js";
import { createEventLog } from "../../events/eventLog.js";
import { createToolRegistry } from "../../agent/tools/index.js";
import { RunManager, RunBusyError } from "../runManager.js";
import type { ModelProvider } from "../../providers/model.js";

const silentModel: ModelProvider = {
  async chat() {
    return { content: null, toolCalls: [], finishReason: "stop", usage: null };
  },
};

function setup(maxSteps = 2) {
  const db = openDb(":memory:");
  const tickets = ticketRepo(db);
  tickets.create({ id: "SUP-1", title: "Bug", body: "breaks" });
  const runs = runRepo(db);
  const probes = probeRepo(db);
  const artifacts = artifactRepo(db);
  const events = createEventLog(eventRepo(db));
  const manager = new RunManager({
    runs,
    tickets,
    events,
    artifacts,
    probes,
    model: silentModel,
    modelId: "fake-model",
    registry: createToolRegistry([]),
    probeProvider: null,
    budgets: { maxSteps, maxMinutes: 1 },
  });
  return { manager, runs, events, db };
}

describe("run manager", () => {
  it("creates a run, refuses a second concurrent run, and settles to failed on the step budget", async () => {
    const { manager, runs, events } = setup(2);
    const run = await manager.start("SUP-1");
    expect(run.ticketId).toBe("SUP-1");
    expect(manager.isBusy()).toBe(true);
    await expect(manager.start("SUP-1")).rejects.toBeInstanceOf(RunBusyError);
    await manager.whenIdle();
    const final = runs.get(run.id);
    expect(final?.status).toBe("failed");
    expect(String(final?.error)).toMatch(/budget exhausted/);
    expect(events.list(run.id).some((e) => e.type === "run_started")).toBe(true);
    expect(manager.isBusy()).toBe(false);
  });

  it("rejects an unknown ticket", async () => {
    const { manager } = setup();
    await expect(manager.start("nope")).rejects.toThrow(/Unknown ticket/);
  });
});
