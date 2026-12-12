import { randomUUID } from "node:crypto";
import type { Run, Ticket, MachineSnapshot } from "../../shared/types.js";
import type { EventLog } from "../events/eventLog.js";
import type { ArtifactRepo } from "../store/artifacts.js";
import type { ProbeRepo, RunRepo } from "../store/runs.js";
import type { TicketRepo } from "../store/tickets.js";
import type { ModelProvider } from "../providers/model.js";
import type { ProbeProvider } from "../providers/sandcovery.js";
import type { BoxHandle } from "../providers/boxlite.js";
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
  createBox?: (runId: string, ticket: Ticket) => Promise<{ box: ToolContext["box"]; publicUrl: string | null }>;
  assembleProof?: (runId: string, ctx: ToolContext) => Promise<void>;
}

export class RunManager {
  private readonly active = new Map<string, Promise<RunResult>>();
  private readonly aborts = new Map<string, AbortController>();
  private readonly boxes = new Map<string, BoxHandle>();

  constructor(private readonly deps: RunManagerDeps) {}

  isBusy(): boolean {
    return this.active.size > 0;
  }

  /** Mark runs that were left active by a previous process as failed. */
  recoverOrphans(): number {
    const stale = this.deps.runs.list().filter((r) => r.status === "running" || r.status === "queued");
    for (const r of stale) {
      this.deps.runs.update(r.id, {
        status: "failed",
        error: "Server restarted while the run was active",
        finishedAt: new Date().toISOString(),
      });
    }
    return stale.length;
  }

  async start(ticketId: string): Promise<Run> {
    if (this.isBusy()) throw new RunBusyError();
    const ticket = this.deps.tickets.get(ticketId);
    if (!ticket) throw new Error(`Unknown ticket ${ticketId}`);
    const id = `run_${randomUUID().slice(0, 8)}`;
    const run = this.deps.runs.create({ id, ticketId, model: this.deps.modelId });
    const abort = new AbortController();
    this.aborts.set(id, abort);
    const task = this.execute(id, ticket.id, abort.signal).finally(() => {
      this.active.delete(id);
      this.aborts.delete(id);
    });
    this.active.set(id, task);
    return run;
  }

  cancel(runId: string): boolean {
    const abort = this.aborts.get(runId);
    if (!abort) return false;
    abort.abort();
    return true;
  }

  async machine(runId: string): Promise<MachineSnapshot | null> {
    const run = this.deps.runs.get(runId);
    if (!run) return null;
    const box = this.boxes.get(runId);
    if (!box) return { running: false, boxId: run.boxId, serviceUrl: run.boxUrl, files: "", serviceLog: "", gitStatus: "" };
    const [files, log, status] = await Promise.all([
      box.exec("sh", ["-c", "ls -la /workspace; echo '--- files ---'; find /workspace/src /workspace/tests -type f 2>/dev/null | sort"], { cwd: "/workspace" }),
      box.exec("sh", ["-c", "tail -40 /tmp/tickets.log 2>/dev/null || echo 'no service log'"]),
      box.exec("sh", ["-c", "git status --short; echo '--- commits ---'; git log --oneline -5"], { cwd: "/workspace" }),
    ]);
    return {
      running: true,
      boxId: box.id,
      serviceUrl: run.boxUrl,
      files: files.stdout || files.stderr,
      serviceLog: log.stdout || log.stderr,
      gitStatus: status.stdout || status.stderr,
    };
  }

  async whenIdle(): Promise<void> {
    await Promise.allSettled([...this.active.values()]);
  }

  private async execute(runId: string, ticketId: string, signal: AbortSignal): Promise<RunResult> {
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
        const { box, publicUrl } = await d.createBox(runId, ticket);
        toolContext.box = box;
        toolContext.boxPublicUrl = publicUrl;
        if (box) {
          this.boxes.set(runId, box);
          d.runs.update(runId, { boxId: box.id, boxUrl: publicUrl });
        }
      }
      const runner = new AgentRunner({
        runId,
        ticket,
        model: d.model,
        registry: d.registry,
        events: d.events,
        toolContext,
        budgets: d.budgets,
        signal,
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
    } finally {
      const box = this.boxes.get(runId);
      this.boxes.delete(runId);
      // Stop the reproduction VM: the evidence is in the bundle and the box disk persists.
      if (box) await box.stop().catch(() => undefined);
    }
  }
}
