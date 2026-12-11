import type { Stage } from "../../shared/types.js";
import type { ToolContext } from "./tools/index.js";

export interface GateResult {
  ok: boolean;
  reason: string;
}

export type Gate = (ctx: ToolContext) => Promise<GateResult>;

export const STAGE_ORDER: Stage[] = ["setup", "reproduce", "localize", "fix", "verify", "report"];

export const STAGE_TITLES: Record<Stage, string> = {
  setup: "Set up the reproduction machine",
  reproduce: "Reproduce the reported failure",
  localize: "Localize the root cause",
  fix: "Fix the defect",
  verify: "Verify the fix",
  report: "Write the proof bundle",
};

export const STAGE_INSTRUCTIONS: Record<Stage, string> = {
  setup:
    "The reproduction box is being prepared with the repository. Confirm the service installs and its health endpoint answers. Use box_exec. Then call finish_stage for 'setup'.",
  reproduce:
    "Write a test that reproduces the REPORTED symptom, save it in the repo's test directory, and run it. The harness requires a failing test artifact whose failure is caused by the reported bug - not a syntax or import error. Iterate until the test fails for the right reason, then call finish_stage for 'reproduce'.",
  localize:
    "Find the root cause with executed evidence. Inspect the failing code path, database rows, and logs. Record at least one finding that cites the events you executed. Then call finish_stage for 'localize'.",
  fix:
    "Apply the smallest correct fix to the repository in the box. Produce a unified diff of your changes. Then call finish_stage for 'fix'.",
  verify:
    "Re-run the exact test from the reproduce stage. It must pass. If it fails, revise the fix. Then call finish_stage for 'verify'.",
  report:
    "Summarize the root cause in two or three sentences, citing executed evidence. Then call finish_stage for 'report'.",
};

export const DEFAULT_GATES: Record<Stage, Gate> = {
  setup: async (ctx) => {
    const ready = ctx.events.list(ctx.runId).some((e) => e.type === "box_ready");
    return ready
      ? { ok: true, reason: "box ready" }
      : { ok: false, reason: "No box_ready event yet - the reproduction machine is not prepared." };
  },
  reproduce: async (ctx) => {
    const art = ctx.artifacts.latest(ctx.runId, "failing_test");
    if (!art) return { ok: false, reason: "No failing test artifact yet. Write and run a test that fails for the reported symptom." };
    if (Number(art.meta.exitCode ?? 0) === 0) return { ok: false, reason: "The recorded test passed - it does not reproduce the bug." };
    return { ok: true, reason: `failing test recorded: ${art.name}` };
  },
  localize: async (ctx) => {
    const art = ctx.artifacts.latest(ctx.runId, "finding");
    if (!art) return { ok: false, reason: "No finding artifact yet. Record a root-cause finding with executed evidence." };
    const cited = art.meta.evidenceEventIds;
    if (!Array.isArray(cited) || cited.length === 0) return { ok: false, reason: "The finding cites no executed evidence." };
    return { ok: true, reason: `finding recorded: ${art.name}` };
  },
  fix: async (ctx) => {
    const art = ctx.artifacts.latest(ctx.runId, "patch");
    if (!art || !art.content.trim()) return { ok: false, reason: "No patch artifact yet." };
    return { ok: true, reason: "patch recorded" };
  },
  verify: async (ctx) => {
    const fail = ctx.artifacts.latest(ctx.runId, "failing_test");
    const pass = ctx.artifacts.latest(ctx.runId, "passing_test");
    if (!pass) return { ok: false, reason: "No passing test artifact yet." };
    if (Number(pass.meta.exitCode ?? 1) !== 0) return { ok: false, reason: "The recorded verification test did not pass." };
    if (fail && pass.meta.testName !== fail.meta.testName) {
      return { ok: false, reason: "The passing test is not the same test that failed - verify the exact same test." };
    }
    return { ok: true, reason: `verified: ${pass.name}` };
  },
  report: async (ctx) => {
    const art = ctx.artifacts.latest(ctx.runId, "bundle");
    if (!art) return { ok: false, reason: "No proof bundle artifact yet." };
    return { ok: true, reason: "proof bundle assembled" };
  },
};

export function nextStage(stage: Stage): Stage | null {
  const i = STAGE_ORDER.indexOf(stage);
  return i >= 0 && i < STAGE_ORDER.length - 1 ? (STAGE_ORDER[i + 1] as Stage) : null;
}

export function stageIndex(stage: Stage): number {
  return STAGE_ORDER.indexOf(stage);
}
