import { describe, expect, it } from "vitest";
import { openDb } from "../../../store/db.js";
import { eventRepo, probeRepo, runRepo } from "../../../store/runs.js";
import { artifactRepo } from "../../../store/artifacts.js";
import { ticketRepo } from "../../../store/tickets.js";
import { createEventLog } from "../../../events/eventLog.js";
import type { BoxExecResult, BoxHandle } from "../../../providers/boxlite.js";
import type { ToolContext } from "../index.js";
import { createFixTools, parseDiffFiles } from "../fix.js";
import { DEFAULT_GATES } from "../../stages.js";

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
  const patchTool = createFixTools().find((t) => t.schema.name === "record_patch")!;
  return { ctx, patchTool, artifacts, events };
}

const DIFF = `diff --git a/src/app.js b/src/app.js
index 111..222 100644
--- a/src/app.js
+++ b/src/app.js
@@ -1,3 +1,3 @@
-old line
+new line
`;

describe("fix tooling", () => {
  it("parses file names out of a unified diff", () => {
    expect(parseDiffFiles(DIFF)).toEqual(["src/app.js"]);
  });

  it("records a non-empty diff as a patch exhibit", async () => {
    const { ctx, patchTool, artifacts } = setup({ exitCode: 0, stdout: DIFF, stderr: "" });
    const result = await patchTool.execute(ctx, {});
    expect(result.isError).toBeFalsy();
    const patch = artifacts.latest("run_1", "patch");
    expect(patch?.meta.files).toEqual(["src/app.js"]);
    expect(patch?.content).toContain("+new line");
  });

  it("rejects an empty diff", async () => {
    const { ctx, patchTool } = setup({ exitCode: 0, stdout: "", stderr: "" });
    const result = await patchTool.execute(ctx, {});
    expect(result.isError).toBe(true);
  });

  it("VERIFY gate accepts the same test passing and refuses a different one", async () => {
    const { ctx, artifacts } = setup({ exitCode: 0, stdout: "", stderr: "" });
    artifacts.create({ runId: "run_1", kind: "failing_test", name: "tests/repro.test.js", content: "", meta: { exitCode: 1, failedTests: ["page 1 has no duplicates"] } });
    artifacts.create({ runId: "run_1", kind: "passing_test", name: "tests/repro.test.js", content: "", meta: { exitCode: 0, passedTests: ["page 1 has no duplicates"] } });
    expect((await DEFAULT_GATES.verify(ctx)).ok).toBe(true);
    artifacts.create({ runId: "run_1", kind: "passing_test", name: "tests/other.test.js", content: "", meta: { exitCode: 0, passedTests: ["unrelated"] } });
    const refused = await DEFAULT_GATES.verify(ctx);
    expect(refused.ok).toBe(false);
    expect(refused.reason).toMatch(/not the same test/);
  });
});
