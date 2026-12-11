import { describe, expect, it } from "vitest";
import { openDb } from "../db.js";
import { ticketRepo } from "../tickets.js";
import { eventRepo, probeRepo, runRepo } from "../runs.js";
import { artifactRepo } from "../artifacts.js";

function setup() {
  const db = openDb(":memory:");
  return {
    db,
    tickets: ticketRepo(db),
    runs: runRepo(db),
    events: eventRepo(db),
    artifacts: artifactRepo(db),
    probes: probeRepo(db),
  };
}

describe("store", () => {
  it("round-trips tickets", () => {
    const { tickets } = setup();
    const t = tickets.create({ id: "SUP-1", title: "Bug", body: "It breaks", severity: "high", seeded: true });
    expect(t.id).toBe("SUP-1");
    expect(t.seeded).toBe(true);
    expect(tickets.list()).toHaveLength(1);
  });

  it("round-trips a run, an event, an artifact and a probe", () => {
    const s = setup();
    s.tickets.create({ id: "SUP-1", title: "Bug", body: "It breaks" });
    const run = s.runs.create({ id: "run_1", ticketId: "SUP-1", model: "test-model" });
    expect(run.status).toBe("queued");
    s.runs.update("run_1", { status: "running", stage: "setup", boxId: "box_1" });
    expect(s.runs.get("run_1")?.stage).toBe("setup");

    const e1 = s.events.append("run_1", "command", { cmd: "echo hi" });
    const e2 = s.events.append("run_1", "output", { out: "hi" });
    expect(e2.seq).toBe(e1.seq + 1);
    expect(s.events.list("run_1")).toHaveLength(2);
    expect(s.events.list("run_1", e1.seq)).toHaveLength(1);

    const art = s.artifacts.create({ runId: "run_1", kind: "failing_test", name: "repro.test.js", content: "x", meta: { exitCode: 1 } });
    expect(s.artifacts.latest("run_1", "failing_test")?.id).toBe(art.id);

    const probe = s.probes.create({ id: "pr_1", runId: "run_1", sandboxId: "sbx_1", provider: "ec2", command: "uname" });
    s.probes.finish("pr_1", { exitCode: 0, output: "Linux", status: "succeeded" });
    expect(s.probes.get(probe.id)?.status).toBe("succeeded");
  });

  it("cascades deletes from runs", () => {
    const s = setup();
    s.tickets.create({ id: "SUP-1", title: "Bug", body: "It breaks" });
    s.runs.create({ id: "run_1", ticketId: "SUP-1", model: "m" });
    s.events.append("run_1", "command", {});
    s.artifacts.create({ runId: "run_1", kind: "log", name: "log", content: "" });
    s.probes.create({ id: "pr_1", runId: "run_1", sandboxId: "sbx_1", provider: null, command: "x" });
    s.db.prepare("DELETE FROM runs WHERE id = ?").run("run_1");
    expect(s.events.list("run_1")).toHaveLength(0);
    expect(s.artifacts.list("run_1")).toHaveLength(0);
    expect(s.probes.list("run_1")).toHaveLength(0);
  });
});
