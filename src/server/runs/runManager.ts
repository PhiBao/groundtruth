import { randomUUID } from "node:crypto";
import type { Run } from "../../shared/types.js";
import type { EventLog } from "../events/eventLog.js";
import type { ArtifactRepo } from "../store/artifacts.js";
import type { ProbeRepo, RunRepo } from "../store/runs.js";
import type { TicketRepo } from "../store/tickets.js";
import type { ModelProvider } from "../providers/model.js";
import type { ProbeProvider } from "../providers/sandcovery.js";
import type { ToolRegistry } from "../agent/tools/index.js";
import type { ToolContext } from "../agent/tools/index.js";
import { AgentRunner, type RunResult } from "../agent/runner.js";

export class RunBusyError extends Error {
  constructor() {
    super("A run is already active");
    this.name = "RunBusyError";
  }
}

export interface RunManagerDeps {
  runs: RunRepo;
  tickets: TicketRepo;
  events: EventLog;
  artifacts: ArtifactRepo;
  probes: ProbeRepo;
  model: ModelProvider;
  modelId: string;
  registry: ToolRegistry;
  probeProvider: ProbeProvider | null;
  budgets: { maxSteps: number; maxMinutes: number };
  createBox?: (runId: string) => Promise<{ box: ToolContext["box"]; publicUrl: string | null }>;
  assembleProof?: (runId: string, ctx: ToolContext) => Promise<void>;
}

export class RunManager {
  private readonly active = new Map<string, Promise<RunResult>>();

  constructor(private readonly deps: RunManagerDeps) {}

  isBusy(): boolean {
    return this.active.size > 0;
  }

  async start(ticketId: string): Promise<Run> {
    if (this.isBusy()) throw new RunBusyError();
    const ticket = this.deps.tickets.get(ticketId);
    if (!ticket) throw new Error(`Unknown ticket ${ticketId}`);
    const id = `run_${randomUUID().slice(0, 8)}`;
    const run = this.deps.runs.create({ id, ticketId, model: this.deps.modelId });
    const task = this.execute(id, ticket.id).finally(() => this.active.delete(id));
    this.active.set(id, task);
    return run;
  }

  async whenIdle(): Promise<void> {
    await Promise.allSettled([...this.active.values()]);
  }

  private async execute(runId: string, ticketId: string): Promise<RunResult> {
    const d = this.deps;
    const ticket = d.tickets.get(ticketId);
    if (!ticket) throw new Error(`Unknown ticket ${ticketId}`);
    d.runs.update(runId, { status: "running" });
    const toolContext: ToolContext = {
      runId,
      box: null,
      events: d.events,
      artifacts: d.artifacts,
      probes: d.probes,
      probeProvider: d.probeProvider,
      boxPublicUrl: null,
    };
    try {
      if (d.createBox) {
        const { box, publicUrl } = await d.createBox(runId);
        toolContext.box = box;
        toolContext.boxPublicUrl = publicUrl;
        if (box) d.runs.update(runId, { boxId: box.id, boxUrl: publicUrl });
      }
      const runner = new AgentRunner({
        runId,
        ticket,
        model: d.model,
        registry: d.registry,
        events: d.events,
        toolContext,
        budgets: d.budgets,
        onStage: (stage) => d.runs.update(runId, { stage }),
        onVerify: d.assembleProof ? async (ctx) => d.assembleProof!(runId, ctx) : undefined,
      });
      const result = await runner.run();
      d.runs.update(runId, {
        status: result.status,
        stage: result.stage,
        error: result.error ?? null,
        finishedAt: new Date().toISOString(),
        summary: result.status === "succeeded" ? "Proof complete" : null,
      });
      return result;
    } catch (e) {
      const error = (e as Error).message;
      d.events.append(runId, "error", { message: error });
      d.runs.update(runId, { status: "failed", error, finishedAt: new Date().toISOString() });
      return { status: "failed", stage: "setup", error, steps: 0 };
    }
  }
}
