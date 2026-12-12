import { z } from "zod";
import type { AgentTool, ToolContext, ToolResult } from "./index.js";

export function parseDiffFiles(diff: string): string[] {
  return [...diff.matchAll(/^diff --git a\/(.+?) b\//gm)].map((m) => m[1] as string);
}

export function createFixTools(): AgentTool[] {
  return [
    {
      schema: {
        name: "record_patch",
        description:
          "Capture the current changes in the reproduction workspace as a unified diff exhibit. Run it after editing files; an empty diff is rejected.",
        parameters: { type: "object", properties: {}, required: [] },
      },
      async execute(ctx: ToolContext, _raw): Promise<ToolResult> {
        if (!ctx.box) return { content: "No reproduction box attached", isError: true };
        const r = await ctx.box.exec("sh", ["-c", "git add -A && git diff --cached -- . ':(exclude)package-lock.json' ':(exclude)pnpm-lock.yaml' ':(exclude)tests/' ':(exclude)data/'"], { cwd: "/workspace" });
        if (r.exitCode !== 0) return { content: `git diff failed: ${r.stderr}`, isError: true };
        if (!r.stdout.trim()) return { content: "No source changes to record - edit the service's source files first (test files and lockfiles are excluded from the patch exhibit).", isError: true };
        const files = parseDiffFiles(r.stdout);
        const artifact = ctx.artifacts.create({
          runId: ctx.runId,
          kind: "patch",
          name: files.join(", ").slice(0, 120) || "patch.diff",
          content: r.stdout,
          meta: { files, excluded: ["tests/", "lockfiles"] },
        });
        const event = ctx.events.append(ctx.runId, "artifact", { kind: "patch", artifactId: artifact.id, files });
        return { content: `patch recorded (${artifact.id}) touching ${files.length} source file(s): ${files.join(", ")} [E${event.id} artifact]` };
      },
    },
    {
      schema: {
        name: "revert_workspace",
        description: "Discard all uncommitted changes in the reproduction workspace and return to the baseline commit.",
        parameters: { type: "object", properties: {}, required: [] },
      },
      async execute(ctx: ToolContext, _raw): Promise<ToolResult> {
        if (!ctx.box) return { content: "No reproduction box attached", isError: true };
        const r = await ctx.box.exec("sh", ["-c", "git reset --hard && git clean -fd"], { cwd: "/workspace" });
        ctx.events.append(ctx.runId, "command", { tool: "revert_workspace", exitCode: r.exitCode });
        return { content: r.exitCode === 0 ? "workspace reverted to baseline" : `revert failed: ${r.stderr}`, isError: r.exitCode !== 0 };
      },
    },
  ];
}
