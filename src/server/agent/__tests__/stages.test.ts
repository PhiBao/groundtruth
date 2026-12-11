import { describe, expect, it } from "vitest";
import { openDb } from "../../store/db.js";
import { eventRepo, probeRepo, runRepo } from "../../store/runs.js";
import { artifactRepo } from "../../store/artifacts.js";
import { ticketRepo } from "../../store/tickets.js";
import { createEventLog } from "../../events/eventLog.js";
import type { ModelProvider, ModelReply } from "../../providers/model.js";
import type { Gate } from "../stages.js";
import { AgentRunner } from "../runner.js";
import { createToolRegistry, type AgentTool, type ToolContext } from "../tools/index.js";

class ScriptedModel implements ModelProvider {
  calls = 0;
  constructor(private readonly replies: ModelReply[]) {}
  async chat(): Promise<ModelReply> {
    const reply = this.replies[this.calls];
    this.calls++;
    return reply ?? { content: null, toolCalls: [], finishReason: "stop", usage: null };
  }
}

function toolCall(name: string, args: Record<string, unknown>, id = `call_${Math.random().toString(36).slice(2, 6)}`): ModelReply {
  return { content: null, toolCalls: [{ id, name, arguments: JSON.stringify(args) }], finishReason: "tool_calls", usage: null };
}

function setup() {
  const db = openDb(":memory:");
  const tickets = ticketRepo(db);
  const ticket = tickets.create({ id: "SUP-1", title: "Bug", body: "It breaks", severity: "high" });
  runRepo(db).create({ id: "run_1", ticketId: ticket.id, model: "fake" });
  const events = createEventLog(eventRepo(db));
  const artifacts = artifactRepo(db);
  const ctx: ToolContext = {
    runId: "run_1",
    box: null,
    events,
    artifacts,
    probes: probeRepo(db),
    probeProvider: null,
    boxPublicUrl: null,
  };
  const noop: AgentTool = {
    schema: { name: "noop", description: "does nothing", parameters: { type: "object", properties: {} } },
    async execute(c) {
      c.events.append(c.runId, "command", { tool: "noop" });
      return { content: "noop done" };
    },
  };
  return { ticket, events, ctx, registry: createToolRegistry([noop]) };
}

const allGatesOk = (): Partial<Record<"setup" | "reproduce" | "localize" | "fix" | "verify" | "report", Gate>> => {
  const ok: Gate = async () => ({ ok: true, reason: "test gate" });
  return { setup: ok, reproduce: ok, localize: ok, fix: ok, verify: ok, report: ok };
};

describe("agent runner stage machine", () => {
  it("advances a stage only when the gate passes, and refuses an unproven stage", async () => {
    const s = setup();
    const model = new ScriptedModel([
      toolCall("finish_stage", { stage: "setup" }),
      toolCall("finish_stage", { stage: "reproduce" }),
      toolCall("noop", {}),
    ]);
    const runner = new AgentRunner({
      runId: "run_1",
      ticket: s.ticket,
      model,
      registry: s.registry,
      events: s.events,
      toolContext: s.ctx,
      gates: { setup: async () => ({ ok: true, reason: "box ready (test)" }) },
      budgets: { maxSteps: 3, maxMinutes: 5 },
    });
    const result = await runner.run();
    expect(result.status).toBe("failed");
    expect(result.stage).toBe("reproduce");
    const types = s.events.list("run_1").map((e) => e.type);
    expect(types).toContain("stage_done");
    expect(types).toContain("warning");
    const warning = s.events.list("run_1").find((e) => e.type === "warning");
    expect(String(warning?.payload.reason)).toMatch(/No failing test artifact/);
  });

  it("walks all six stages to a successful proof when every gate passes", async () => {
    const s = setup();
    const model = new ScriptedModel([
      toolCall("finish_stage", { stage: "setup" }),
      toolCall("finish_stage", { stage: "reproduce" }),
      toolCall("finish_stage", { stage: "localize" }),
      toolCall("finish_stage", { stage: "fix" }),
      toolCall("finish_stage", { stage: "verify" }),
      toolCall("finish_stage", { stage: "report" }),
    ]);
    const runner = new AgentRunner({
      runId: "run_1",
      ticket: s.ticket,
      model,
      registry: s.registry,
      events: s.events,
      toolContext: s.ctx,
      gates: allGatesOk(),
      budgets: { maxSteps: 10, maxMinutes: 5 },
    });
    const result = await runner.run();
    expect(result.status).toBe("succeeded");
    expect(result.stage).toBe("report");
    const done = s.events.list("run_1").filter((e) => e.type === "stage_done");
    expect(done).toHaveLength(6);
  });

  it("refuses to skip ahead", async () => {
    const s = setup();
    const model = new ScriptedModel([toolCall("finish_stage", { stage: "verify" })]);
    const runner = new AgentRunner({
      runId: "run_1",
      ticket: s.ticket,
      model,
      registry: s.registry,
      events: s.events,
      toolContext: s.ctx,
      gates: allGatesOk(),
      budgets: { maxSteps: 1, maxMinutes: 5 },
    });
    await runner.run();
    const warning = s.events.list("run_1").find((e) => e.type === "warning");
    expect(String(warning?.payload.reason)).toMatch(/Refused to skip/);
    expect(s.events.list("run_1").some((e) => e.type === "stage_done")).toBe(false);
  });
});
