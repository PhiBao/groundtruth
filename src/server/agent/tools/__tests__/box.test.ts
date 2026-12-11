import { describe, expect, it } from "vitest";
import { openDb } from "../../../store/db.js";
import { eventRepo, probeRepo, runRepo } from "../../../store/runs.js";
import { artifactRepo } from "../../../store/artifacts.js";
import { ticketRepo } from "../../../store/tickets.js";
import { createEventLog } from "../../../events/eventLog.js";
import type { BoxHandle, BoxExecResult } from "../../../providers/boxlite.js";
import { createBoxTools, OUTPUT_LIMIT, truncate } from "../box.js";
import type { ToolContext } from "../index.js";

function fakeBox(exec: (cmd: string, args: string[]) => Promise<BoxExecResult>): BoxHandle {
  return {
    id: "box_fake",
    name: "fake",
    exec,
    copyIn: async () => undefined,
    tunnel: async () => "https://example.com",
    stop: async () => undefined,
    remove: async () => undefined,
  };
}

function setup(box: BoxHandle | null) {
  const db = openDb(":memory:");
  ticketRepo(db).create({ id: "SUP-1", title: "Bug", body: "breaks" });
  runRepo(db).create({ id: "run_1", ticketId: "SUP-1", model: "m" });
  const events = createEventLog(eventRepo(db));
  const artifacts = artifactRepo(db);
  const ctx: ToolContext = {
    runId: "run_1",
    box,
    events,
    artifacts,
    probes: probeRepo(db),
    probeProvider: null,
    boxPublicUrl: null,
  };
  return { ctx, events, artifacts };
}

const execTool = createBoxTools().find((t) => t.schema.name === "box_exec")!;

describe("box tools", () => {
  it("runs a command and records command + output events", async () => {
    const { ctx, events } = setup(fakeBox(async () => ({ exitCode: 0, stdout: "hello\n", stderr: "" })));
    const result = await execTool.execute(ctx, { cmd: "echo", args: ["hello"] });
    expect(result.isError).toBe(false);
    expect(result.content).toContain("exit 0");
    expect(result.content).toContain("hello");
    const recorded = events.list("run_1");
    expect(recorded.map((e) => e.type)).toEqual(["command", "output"]);
    expect(recorded[1]?.payload.exitCode).toBe(0);
  });

  it("flags a non-zero exit as an error", async () => {
    const { ctx } = setup(fakeBox(async () => ({ exitCode: 2, stdout: "", stderr: "boom" })));
    const result = await execTool.execute(ctx, { cmd: "false" });
    expect(result.isError).toBe(true);
    expect(result.content).toContain("exit 2");
    expect(result.content).toContain("boom");
  });

  it("propagates a timeout rejection", async () => {
    const { ctx } = setup(
      fakeBox(async () => {
        throw new Error("execution timed out after 1s");
      }),
    );
    await expect(execTool.execute(ctx, { cmd: "sleep", args: ["10"] })).rejects.toThrow(/timed out/);
  });

  it("truncates long output and stores the full log as an artifact", async () => {
    const long = "x".repeat(OUTPUT_LIMIT + 500);
    const { ctx, events, artifacts } = setup(fakeBox(async () => ({ exitCode: 0, stdout: long, stderr: "" })));
    const result = await execTool.execute(ctx, { cmd: "cat", args: ["big"] });
    expect(result.content).toContain("truncated");
    const output = events.list("run_1")[1];
    expect(String(output?.payload.stdout).length).toBeLessThan(long.length);
    expect(artifacts.list("run_1")).toHaveLength(1);
  });

  it("has a truncate helper with an honest marker", () => {
    const { text, truncated } = truncate("abcdef", 3);
    expect(truncated).toBe(true);
    expect(text.startsWith("abc")).toBe(true);
  });
});
