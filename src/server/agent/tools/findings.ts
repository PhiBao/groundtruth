import { z } from "zod";
import type { AgentTool, ToolContext, ToolResult } from "./index.js";

const findingArgs = z.object({
  claim: z.string().min(10).max(2000).describe("The root-cause claim, naming the offending symbol or behavior"),
  evidenceEventIds: z.array(z.number().int().positive()).min(1).describe("Ids of executed events that support the claim"),
});

export function createFindingTools(): AgentTool[] {
  return [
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
        ctx.events.append(ctx.runId, "finding", {
          claim: a.claim,
          evidenceEventIds: a.evidenceEventIds,
          artifactId: artifact.id,
        });
        return { content: `finding recorded (${artifact.id}) citing events ${a.evidenceEventIds.join(", ")}` };
      },
    },
  ];
}
