import { describe, expect, it } from "vitest";
import { ProofBundleSchema } from "../../../shared/schemas.js";
import { openDb } from "../../store/db.js";
import { eventRepo, probeRepo, runRepo } from "../../store/runs.js";
import { artifactRepo } from "../../store/artifacts.js";
import { ticketRepo } from "../../store/tickets.js";
import { createEventLog } from "../../events/eventLog.js";
import { assembleBundle, attest, BundleIncompleteError, canonicalJson } from "../bundle.js";

function setup() {
  const db = openDb(":memory:");
  const tickets = ticketRepo(db);
  const ticket = tickets.create({ id: "SUP-104", title: "Duplicate tickets", body: "page 1 repeats" });
  const runs = runRepo(db);
  const run = runs.create({ id: "run_1", ticketId: ticket.id, model: "test-model" });
  runs.update("run_1", { status: "running", boxId: "box_1", boxUrl: "https://box.example" });
  const artifacts = artifactRepo(db);
  const probes = probeRepo(db);
  const events = createEventLog(eventRepo(db));
  return { db, tickets, ticket, runs, run, artifacts, probes, events };
}

function withProof() {
  const s = setup();
  const e1 = s.events.append("run_1", "command", { cmd: "node --test tests/repro.test.js" });
  const e2 = s.events.append("run_1", "output", { exitCode: 1 });
  s.artifacts.create({
    runId: "run_1",
    kind: "failing_test",
    name: "tests/repro.test.js",
    content: "not ok 1 - page 1 has no duplicates",
    meta: { exitCode: 1, testFile: "tests/repro.test.js", failedTests: ["page 1 has no duplicates"] },
  });
  s.artifacts.create({
    runId: "run_1",
    kind: "finding",
    name: "finding-1",
    content: "LEFT JOIN fans out rows",
    meta: { evidenceEventIds: [e1.id, e2.id] },
  });
  s.artifacts.create({ runId: "run_1", kind: "patch", name: "src/app.js", content: "diff --git a/src/app.js b/src/app.js\n+fix", meta: { files: ["src/app.js"] } });
  s.artifacts.create({
    runId: "run_1",
    kind: "passing_test",
    name: "tests/repro.test.js",
    content: "ok 1 - page 1 has no duplicates",
    meta: { exitCode: 0, testFile: "tests/repro.test.js", passedTests: ["page 1 has no duplicates"] },
  });
  s.probes.create({ id: "pr_1", runId: "run_1", sandboxId: "sbx_1", provider: "ec2", command: "uname" });
  s.probes.finish("pr_1", { exitCode: 0, output: "Linux", status: "succeeded" });
  return s;
}

describe("proof bundle", () => {
  it("assembles a bundle that satisfies the shared schema", () => {
    const s = withProof();
    const run = s.runs.get("run_1")!;
    const bundle = assembleBundle({ run, ticket: s.ticket, artifacts: s.artifacts, probes: s.probes, events: s.events });
    expect(ProofBundleSchema.parse(bundle)).toBeTruthy();
    expect(bundle.citations.length).toBe(2);
    expect(bundle.environment.probes).toHaveLength(1);
    expect(bundle.failingTest.name).toBe("page 1 has no duplicates");
    expect(bundle.passingTest.name).toBe("page 1 has no duplicates");
  });

  it("is stable across reads and changes when an artifact is tampered with", () => {
    const s = withProof();
    const run = s.runs.get("run_1")!;
    const a = assembleBundle({ run, ticket: s.ticket, artifacts: s.artifacts, probes: s.probes, events: s.events });
    const b = assembleBundle({ run, ticket: s.ticket, artifacts: s.artifacts, probes: s.probes, events: s.events });
    expect(a.attestation).toBe(b.attestation);

    s.db.prepare("UPDATE artifacts SET content = 'tampered' WHERE kind = 'patch'").run();
    const c = assembleBundle({ run, ticket: s.ticket, artifacts: s.artifacts, probes: s.probes, events: s.events });
    expect(c.attestation).not.toBe(a.attestation);
  });

  it("refuses to assemble without the proof exhibits", () => {
    const s = setup();
    const run = s.runs.get("run_1")!;
    expect(() => assembleBundle({ run, ticket: s.ticket, artifacts: s.artifacts, probes: s.probes, events: s.events })).toThrow(BundleIncompleteError);
  });

  it("canonical json sorts keys deterministically", () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: [3, { z: 1, y: 2 }] } })).toBe('{"a":{"c":[3,{"y":2,"z":1}],"d":2},"b":1}');
    expect(attest).toBeTypeOf("function");
  });
});
