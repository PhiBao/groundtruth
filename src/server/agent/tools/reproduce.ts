import { z } from "zod";
import type { AgentTool, ToolContext, ToolResult } from "./index.js";

const INFRA_PATTERNS = [
  /Cannot find module/i,
  /ERR_MODULE_NOT_FOUND/,
  /SyntaxError/,
  /ERR_UNKNOWN_FILE_EXTENSION/,
  /failed to load/i,
];

export type FailureClass = "assertion" | "infra";

/** Distinguishes a real reproduction (an assertion failed) from the test itself being broken. */
export function classifyFailure(output: string): FailureClass {
  return INFRA_PATTERNS.some((p) => p.test(output)) ? "infra" : "assertion";
}

export function parseTap(output: string): { failed: string[]; passed: string[] } {
  const failed: string[] = [];
  const passed: string[] = [];
  for (const line of output.split("\n")) {
    const fail = line.match(/^\s*not ok \d+ - (.+?)\s*$/);
    if (fail?.[1]) failed.push(fail[1]);
    const pass = line.match(/^\s*ok \d+ - (.+?)\s*$/);
    if (pass?.[1]) passed.push(pass[1]);
  }
  return { failed, passed };
}

const runTestArgs = z.object({
  path: z.string().min(1).describe("Test file path relative to /workspace, e.g. tests/repro.test.js"),
  timeoutSecs: z.number().int().positive().max(600).optional(),
});

export function createReproduceTools(): AgentTool[] {
  return [
    {
      schema: {
        name: "run_test",
        description:
          "Run one test file with `node --test` inside the reproduction machine and record the result as an exhibit. A failing run becomes the 'failing test'; a passing run becomes the 'passing test'. Use it for both the reproduction and the verification.",
        parameters: {
          type: "object",
          properties: {
            path: { type: "string", description: "Test file path relative to /workspace" },
            timeoutSecs: { type: "number", description: "Timeout in seconds (default 120)" },
          },
          required: ["path"],
        },
      },
      async execute(ctx: ToolContext, raw): Promise<ToolResult> {
        const a = runTestArgs.parse(raw);
        if (!ctx.box) return { content: "No reproduction box attached", isError: true };
        const r = await ctx.box.exec("node", ["--test", a.path], { cwd: "/workspace", timeoutSecs: a.timeoutSecs ?? 120 });
        const output = `${r.stdout}\n${r.stderr}`;
        const { failed, passed } = parseTap(output);
        const failureClass = classifyFailure(output);
        const kind = r.exitCode === 0 ? "passing_test" : "failing_test";
        const artifact = ctx.artifacts.create({
          runId: ctx.runId,
          kind,
          name: a.path,
          content: output,
          meta: { exitCode: r.exitCode, testFile: a.path, failedTests: failed, passedTests: passed, failureClass },
        });
        const event = ctx.events.append(ctx.runId, "artifact", {
          kind,
          name: a.path,
          artifactId: artifact.id,
          exitCode: r.exitCode,
          failedTests: failed,
          failureClass,
        });
        return {
          content: `exit ${r.exitCode} (${kind})\nfailed: ${failed.join(", ") || "none"}\npassed: ${passed.length}\n--- output tail ---\n${output.slice(-3000)}\n[E${event.id} artifact ${artifact.id}]`,
          isError: false,
        };
      },
    },
  ];
}
