import { describe, expect, it } from "vitest";
import { openDb } from "../../../store/db.js";
import { eventRepo, probeRepo, runRepo } from "../../../store/runs.js";
import { artifactRepo } from "../../../store/artifacts.js";
import { ticketRepo } from "../../../store/tickets.js";
import { createEventLog } from "../../../events/eventLog.js";
import type { BoxExecResult, BoxHandle } from "../../../providers/boxlite.js";
import type { ToolContext } from "../index.js";
import { classifyFailure, createReproduceTools, parseTap } from "../reproduce.js";
import { DEFAULT_GATES } from "../../stages.js";

const TAP_FAIL = `TAP version 13
# Subtest: page 1 has no duplicates
not ok 1 - page 1 has no duplicates
  ---
  error: 'expected 8 to be 10'
  ---
# fail 1
`;
const TAP_PASS = `TAP version 13
ok 1 - page 1 has no duplicates
# pass 1
`;

function fakeBox(result: BoxExecResult): BoxHandle {
  return {
    id: "box_fake",
    name: "fake",
    exec: async () => result,
    copyIn: async () => undefined,
    tunnel: async () => "https://example.com",
    stop: async () => undefined,
    remove: async () => undefined,
  };
}

function setup(result: BoxExecResult) {
  const db = openDb(":memory:");
  ticketRepo(db).create({ id: "SUP-1", title: "Bug", body: "breaks" });
  runRepo(db).create({ id: "run_1", ticketId: "SUP-1", model: "m" });
  const events = createEventLog(eventRepo(db));
  const artifacts = artifactRepo(db);
  const ctx: ToolContext = {
    runId: "run_1",
    box: fakeBox(result),
    events,
    artifacts,
    probes: probeRepo(db),
    probeProvider: null,
    boxPublicUrl: null,
  };
  const tool = createReproduceTools().find((t) => t.schema.name === "run_test")!;
  return { ctx, tool, artifacts, events };
}

describe("reproduce tooling", () => {
  it("classifies assertion failures vs broken tests", () => {
    expect(classifyTap(TAP_FAIL)).toBe("assertion");
    expect(classifyFailure("Error: Cannot find module '../src/app.js'")).toBe("infra");
    expect(classifyFailure("SyntaxError: Unexpected token")).toBe("infra");
  });

  it("parses TAP test names", () => {
    expect(parseTap(TAP_FAIL).failed).toEqual(["page 1 has no duplicates"]);
    expect(parseTap(TAP_PASS).passed).toEqual(["page 1 has no duplicates"]);
  });

  it("records a failing run as a failing_test exhibit", async () => {
    const { ctx, tool, artifacts } = setup({ exitCode: 1, stdout: TAP_FAIL, stderr: "" });
    const result = await tool.execute(ctx, { path: "tests/repro.test.js" });
    expect(result.content).toContain("exit 1");
    const art = artifacts.latest("run_1", "failing_test");
    expect(art?.meta.failedTests).toEqual(["page 1 has no duplicates"]);
    expect(art?.meta.failureClass).toBe("assertion");
  });

  it("records a passing run as a passing_test exhibit", async () => {
    const { ctx, tool, artifacts } = setup({ exitCode: 0, stdout: TAP_PASS, stderr: "" });
    await tool.execute(ctx, { path: "tests/repro.test.js" });
    expect(artifacts.latest("run_1", "passing_test")?.meta.passedTests).toEqual(["page 1 has no duplicates"]);
  });

  it("the REPRODUCE gate refuses an unproven or infra-broken failure", async () => {
    const bad = setup({ exitCode: 1, stdout: "Error: Cannot find module './x'\nnot ok 1 - load test\n", stderr: "" });
    await bad.tool.execute(bad.ctx, { path: "tests/repro.test.js" });
    const refused = await DEFAULT_GATES.reproduce(bad.ctx);
    expect(refused.ok).toBe(false);
    expect(refused.reason).toMatch(/infrastructure reason|No failing test name/);

    const good = setup({ exitCode: 1, stdout: TAP_FAIL, stderr: "" });
    await good.tool.execute(good.ctx, { path: "tests/repro.test.js" });
    const accepted = await DEFAULT_GATES.reproduce(good.ctx);
    expect(accepted.ok).toBe(true);
  });
});

function classifyTap(output: string) {
  return classifyFailure(output);
}
