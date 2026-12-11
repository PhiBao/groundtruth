import { describe, expect, it } from "vitest";
import { openDb } from "../../../store/db.js";
import { eventRepo, probeRepo, runRepo } from "../../../store/runs.js";
import { artifactRepo } from "../../../store/artifacts.js";
import { ticketRepo } from "../../../store/tickets.js";
import { createEventLog } from "../../../events/eventLog.js";
import type { ToolContext } from "../index.js";
import { createFindingTools } from "../findings.js";
import { DEFAULT_GATES } from "../../stages.js";

function setup() {
  const db = openDb(":memory:");
  ticketRepo(db).create({ id: "SUP-1", title: "Bug", body: "breaks" });
  runRepo(db).create({ id: "run_1", ticketId: "SUP-1", model: "m" });
  const events = createEventLog(eventRepo(db));
  const execution = events.append("run_1", "command", { cmd: "node --test" });
  const output = events.append("run_1", "output", { exitCode: 1, stdout: "not ok" });
  const ctx: ToolContext = {
    runId: "run_1",
    box: null,
    events,
    artifacts: artifactRepo(db),
    probes: probeRepo(db),
    probeProvider: null,
    boxPublicUrl: null,
  };
  const tool = createFindingTools()[0]!;
  return { ctx, tool, execution, output };
}

describe("record_finding", () => {
  it("rejects a finding with no evidence", async () => {
    const { ctx, tool } = setup();
    await expect(tool.execute(ctx, { claim: "the bug is in the join", evidenceEventIds: [] })).rejects.toThrow();
  });

  it("rejects event ids that do not exist in this run", async () => {
    const { ctx, tool } = setup();
    const result = await tool.execute(ctx, { claim: "the bug is in the join query", evidenceEventIds: [999999] });
    expect(result.isError).toBe(true);
    expect(result.content).toMatch(/do not exist/);
  });

  it("accepts a cited finding and satisfies the LOCALIZE gate", async () => {
    const { ctx, tool, execution, output } = setup();
    const result = await tool.execute(ctx, {
      claim: "LEFT JOIN comments fans out rows, so ticket T-102 appears twice on page 1",
      evidenceEventIds: [execution.id, output.id],
    });
    expect(result.isError).toBeFalsy();
    const gate = await DEFAULT_GATES.localize(ctx);
    expect(gate.ok).toBe(true);
  });

  it("the LOCALIZE gate refuses an uncited finding", async () => {
    const { ctx } = setup();
    expect((await DEFAULT_GATES.localize(ctx)).ok).toBe(false);
  });
});
