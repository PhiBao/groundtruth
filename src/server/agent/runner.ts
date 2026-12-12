import type { ChatMessage, ChatToolCall, ModelProvider, ToolSchema } from "../providers/model.js";
import type { EventLog } from "../events/eventLog.js";
import type { Stage, Ticket } from "../../shared/types.js";
import { STAGE_ORDER, nextStage, stageIndex, DEFAULT_GATES, type Gate } from "./stages.js";
import { stagePrompt, systemPrompt } from "./prompt.js";
import type { ToolContext, ToolRegistry } from "./tools/index.js";

export interface RunnerBudgets {
  maxSteps: number;
  maxMinutes: number;
}

export interface RunnerOptions {
  runId: string;
  ticket: Ticket;
  model: ModelProvider;
  registry: ToolRegistry;
  events: EventLog;
  toolContext: ToolContext;
  gates?: Partial<Record<Stage, Gate>>;
  budgets: RunnerBudgets;
  onStage?: (stage: Stage) => void;
  onVerify?: (ctx: ToolContext) => Promise<void>;
  signal?: AbortSignal;
}

export interface RunResult {
  status: "succeeded" | "failed";
  stage: Stage;
  error?: string;
  steps: number;
}

const FINISH_STAGE_SCHEMA: ToolSchema = {
  name: "finish_stage",
  description:
    "Declare the current stage complete. The harness verifies the stage's artifacts by execution before accepting. Requesting an earlier stage revisits it; you cannot skip ahead.",
  parameters: {
    type: "object",
    properties: {
      stage: { type: "string", enum: STAGE_ORDER, description: "Stage you are finishing" },
      summary: { type: "string", description: "One line on what was proven" },
    },
    required: ["stage"],
  },
};

export class AgentRunner {
  private stage: Stage = "setup";
  private steps = 0;
  private readonly startedAt = Date.now();
  private readonly gates: Record<Stage, Gate>;

  constructor(private readonly opts: RunnerOptions) {
    this.gates = { ...DEFAULT_GATES, ...opts.gates };
  }

  async run(): Promise<RunResult> {
    const { runId, events } = this.opts;
    events.append(runId, "run_started", { ticketId: this.opts.ticket.id, model: "groundtruth" });
    this.enterStage(this.stage);

    const messages: ChatMessage[] = [
      { role: "system", content: systemPrompt() },
      { role: "user", content: stagePrompt(this.opts.ticket, this.stage) },
    ];

    for (;;) {
      if (this.opts.signal?.aborted) {
        return this.fail("Cancelled before the proof was complete");
      }
      if (this.steps >= this.opts.budgets.maxSteps) {
        return this.fail("Step budget exhausted before the proof was complete");
      }
      if (Date.now() - this.startedAt > this.opts.budgets.maxMinutes * 60_000) {
        return this.fail("Time budget exhausted before the proof was complete");
      }

      let reply;
      try {
        reply = await this.opts.model.chat({
          messages,
          tools: [...this.opts.registry.schemas(), FINISH_STAGE_SCHEMA],
          signal: this.opts.signal,
        });
      } catch (e) {
        return this.fail(`Model call failed: ${(e as Error).message}`);
      }
      this.steps++;

      if (reply.content?.trim()) {
        events.append(runId, "hypothesis", { text: reply.content.slice(0, 2000) });
      }
      if (!reply.toolCalls.length) {
        messages.push({ role: "assistant", content: reply.content ?? "" });
        messages.push({ role: "user", content: "Continue. Use a tool, or finish_stage if the stage's proof exists." });
        continue;
      }

      messages.push({ role: "assistant", content: reply.content, toolCalls: reply.toolCalls });
      for (const call of reply.toolCalls) {
        const result = await this.handleToolCall(call);
        messages.push({ role: "tool", toolCallId: call.id, content: result.content });
        if (result.finished) {
          events.append(runId, "run_finished", { status: "succeeded", stage: this.stage });
          return { status: "succeeded", stage: this.stage, steps: this.steps };
        }
      }
    }
  }

  private enterStage(stage: Stage): void {
    this.stage = stage;
    this.opts.events.append(this.opts.runId, "stage_started", { stage });
    this.opts.onStage?.(stage);
  }

  private fail(error: string): RunResult {
    this.opts.events.append(this.opts.runId, "run_finished", { status: "failed", stage: this.stage, error });
    return { status: "failed", stage: this.stage, error, steps: this.steps };
  }

  private async handleToolCall(call: ChatToolCall): Promise<{ content: string; finished?: boolean }> {
    const { runId, events } = this.opts;
    let args: Record<string, unknown> = {};
    try {
      args = call.arguments ? (JSON.parse(call.arguments) as Record<string, unknown>) : {};
    } catch {
      return { content: `Invalid JSON arguments for ${call.name}` };
    }

    if (call.name === "finish_stage") {
      const requested = String(args.stage ?? "") as Stage;
      if (!STAGE_ORDER.includes(requested)) return { content: `Unknown stage: ${requested}` };
      const current = stageIndex(this.stage);
      const target = stageIndex(requested);

      if (target < current) {
        this.enterStage(requested);
        return { content: `Revisiting stage '${requested}'. Its gate will be checked again when you finish it.` };
      }
      if (target > current) {
        events.append(runId, "warning", { reason: `Refused to skip to '${requested}'`, stage: this.stage });
        return { content: `REFUSED: you are in '${this.stage}' - finish it before '${requested}'.` };
      }

      const gate = await this.gates[requested](this.opts.toolContext);
      if (!gate.ok) {
        events.append(runId, "warning", { reason: gate.reason, stage: requested });
        return { content: `REFUSED: ${gate.reason}` };
      }
      events.append(runId, "stage_done", { stage: requested, reason: gate.reason });
      if (requested === "verify") await this.opts.onVerify?.(this.opts.toolContext);
      const next = nextStage(requested);
      if (!next) return { content: `Stage '${requested}' accepted. The proof is complete.`, finished: true };
      this.enterStage(next);
      return { content: `Stage '${requested}' accepted: ${gate.reason}. Now in '${next}'.` };
    }

    const tool = this.opts.registry.get(call.name);
    if (!tool) return { content: `Unknown tool: ${call.name}` };
    try {
      const result = await tool.execute(this.opts.toolContext, args);
      return { content: result.content };
    } catch (e) {
      const message = (e as Error).message;
      events.append(runId, "error", { tool: call.name, message });
      return { content: `Tool ${call.name} failed: ${message}` };
    }
  }
}
