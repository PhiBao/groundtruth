import { z } from "zod";
import type { AgentTool, ToolContext, ToolResult } from "./index.js";
import type { EventType } from "../../../shared/types.js";

function summarizeEvent(type: EventType, p: Record<string, unknown>): string {
  const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));
  switch (type) {
    case "command":
      return `$ ${s(p.cmd ?? p.tool)} ${Array.isArray(p.args) ? (p.args as string[]).join(" ") : ""}`.slice(0, 180);
    case "output":
      return `exit ${s(p.exitCode)} - ${(s(p.stdout) || s(p.stderr)).replace(/\s+/g, " ").slice(0, 140)}`;
    case "hypothesis":
      return s(p.text).slice(0, 180);
    case "finding":
      return `${s(p.claim).slice(0, 160)} (cites ${Array.isArray(p.evidenceEventIds) ? (p.evidenceEventIds as number[]).join(",") : ""})`;
    case "artifact":
      return `${s(p.kind)} ${s(p.name)} ${s(p.artifactId)} exit ${s(p.exitCode)}`;
    case "warning":
      return s(p.reason).slice(0, 180);
    case "error":
      return s(p.message).slice(0, 180);
    case "stage_started":
    case "stage_done":
      return s(p.stage);
    case "box_ready":
      return `box ${s(p.boxId)}`;
    case "probe_started":
    case "probe_finished":
      return `probe ${s(p.sandboxId)} ${s(p.provider)} ${s(p.status)}`;
    case "tool_resolved":
      return `tool ${s(p.name)} ${s(p.status)}`;
    case "run_started":
    case "run_finished":
      return `run ${s(p.status ?? "started")}`;
    default:
      return JSON.stringify(p).slice(0, 140);
  }
}

const findingArgs = z.object({
  claim: z.string().min(10).max(2000).describe("The root-cause claim, naming the offending symbol or behavior"),
  evidenceEventIds: z.array(z.number().int().positive()).min(1).describe("Ids of executed events that support the claim"),
});

export function createFindingTools(): AgentTool[] {
  return [
    {
      schema: {
        name: "read_ledger",
        description:
          "Read your own event ledger: the executed commands, outputs, artifacts and findings of this run, each with its id (E12). The ledger lives outside the box - never search the filesystem for it. Use the ids to cite evidence in record_finding.",
        parameters: {
          type: "object",
          properties: {
            limit: { type: "number", description: "How many recent events (default 20, max 100)" },
            type: { type: "string", description: "Optional event type filter, e.g. command or artifact" },
          },
        },
      },
      async execute(ctx: ToolContext, raw): Promise<ToolResult> {
        const a = z.object({ limit: z.number().int().positive().max(100).default(20), type: z.string().optional() }).parse(raw);
        let events = ctx.events.list(ctx.runId);
        if (a.type) events = events.filter((e) => e.type === a.type);
        events = events.slice(-a.limit);
        if (!events.length) return { content: "The ledger is empty." };
        const lines = events.map((e) => `E${e.id} ${e.type} - ${summarizeEvent(e.type, e.payload)}`);
        return { content: lines.join("\n") };
      },
    },
    {
      schema: {
        name: "record_finding",
        description:
          "Record a root-cause finding backed by executed evidence. Every claim must cite event ids from this run that you actually produced (commands, outputs, artifacts). Uncited findings are rejected.",
        parameters: {
          type: "object",
          properties: {
            claim: { type: "string", description: "Root-cause claim naming the offending symbol or behavior" },
            evidenceEventIds: { type: "array", items: { type: "number" }, description: "Executed event ids supporting the claim" },
          },
          required: ["claim", "evidenceEventIds"],
        },
      },
      async execute(ctx: ToolContext, raw): Promise<ToolResult> {
        const a = findingArgs.parse(raw);
        const known = new Set(ctx.events.list(ctx.runId).map((e) => e.id));
        const unknown = a.evidenceEventIds.filter((id) => !known.has(id));
        if (unknown.length) {
          return { content: `Rejected: event ids ${unknown.join(", ")} do not exist in this run. Cite events you actually executed.`, isError: true };
        }
        const artifact = ctx.artifacts.create({
          runId: ctx.runId,
          kind: "finding",
          name: `finding-${a.evidenceEventIds.join("-")}`,
          content: a.claim,
          meta: { evidenceEventIds: a.evidenceEventIds },
        });
        const event = ctx.events.append(ctx.runId, "finding", {
          claim: a.claim,
          evidenceEventIds: a.evidenceEventIds,
          artifactId: artifact.id,
        });
        return { content: `finding recorded (${artifact.id}) citing events ${a.evidenceEventIds.join(", ")} [E${event.id} finding]` };
      },
    },
  ];
}
