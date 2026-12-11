import { describe, expect, it } from "vitest";
import { openDb } from "../../../store/db.js";
import { eventRepo, probeRepo, runRepo } from "../../../store/runs.js";
import { artifactRepo } from "../../../store/artifacts.js";
import { ticketRepo } from "../../../store/tickets.js";
import { createEventLog } from "../../../events/eventLog.js";
import type { ToolContext } from "../index.js";
import { createProbeTools } from "../probes.js";
import type { ProbeProvider, ProbeSandbox } from "../../../providers/sandcovery.js";

function setup(provider: ProbeProvider | null) {
  const db = openDb(":memory:");
  ticketRepo(db).create({ id: "SUP-1", title: "Bug", body: "breaks" });
  runRepo(db).create({ id: "run_1", ticketId: "SUP-1", model: "m" });
  const events = createEventLog(eventRepo(db));
  const probes = probeRepo(db);
  const ctx: ToolContext = {
    runId: "run_1",
    box: null,
    events,
    artifacts: artifactRepo(db),
    probes,
    probeProvider: provider,
    boxPublicUrl: null,
  };
  const tool = createProbeTools()[0]!;
  return { ctx, tool, events, probes };
}

function fakeProvider(): { provider: ProbeProvider; destroyed: () => boolean } {
  let destroyed = false;
  const sandbox: ProbeSandbox = {
    id: "sbx_test",
    provider: "ec2",
    async exec(command) {
      return { exitCode: 0, stdout: `ran: ${command.slice(0, 40)}`, stderr: "" };
    },
    async destroy() {
      destroyed = true;
    },
  };
  return {
    provider: { kind: "sandcovery", createSandbox: async () => sandbox },
    destroyed: () => destroyed,
  };
}

describe("spawn_probe", () => {
  it("runs a probe in an ephemeral sandbox, records it, and destroys the sandbox", async () => {
    const fake = fakeProvider();
    const { ctx, tool, events, probes } = setup(fake.provider);
    const result = await tool.execute(ctx, { language: "sh", code: "echo hello" });
    expect(result.isError).toBeFalsy();
    expect(result.content).toContain("sbx_test");
    expect(result.content).toContain("(ec2)");
    expect(fake.destroyed()).toBe(true);
    expect(events.list("run_1").map((e) => e.type)).toEqual(["probe_started", "probe_finished"]);
    expect(probes.list("run_1")[0]?.status).toBe("succeeded");
  });

  it("fails honestly when Sandcovery is not configured", async () => {
    const { ctx, tool } = setup(null);
    const result = await tool.execute(ctx, { code: "echo hello" });
    expect(result.isError).toBe(true);
    expect(result.content).toMatch(/not available/);
  });
});
