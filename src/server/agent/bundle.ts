import { createHash } from "node:crypto";
import type { ProofBundle, Run, Ticket } from "../../shared/types.js";
import type { ArtifactRepo } from "../store/artifacts.js";
import type { ProbeRepo } from "../store/runs.js";
import type { EventLog } from "../events/eventLog.js";

export class BundleIncompleteError extends Error {
  constructor(readonly missing: string[]) {
    super(`Proof bundle is not ready: missing ${missing.join(", ")}`);
    this.name = "BundleIncompleteError";
  }
}

/** Deterministic JSON: object keys sorted at every depth. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function attest(bundle: Omit<ProofBundle, "attestation">): string {
  return createHash("sha256").update(canonicalJson(bundle)).digest("hex");
}

export interface AssembleDeps {
  run: Run;
  ticket: Ticket;
  artifacts: ArtifactRepo;
  probes: ProbeRepo;
  events: EventLog;
}

export function assembleBundle(deps: AssembleDeps): ProofBundle {
  const { run, ticket, artifacts, probes, events } = deps;
  const failing = artifacts.latest(run.id, "failing_test");
  const patch = artifacts.latest(run.id, "patch");
  const passing = artifacts.latest(run.id, "passing_test");
  const findings = artifacts.list(run.id).filter((a) => a.kind === "finding");

  const missing: string[] = [];
  if (!failing) missing.push("failing_test");
  if (!patch) missing.push("patch");
  if (!passing) missing.push("passing_test");
  if (!findings.length) missing.push("finding");
  if (missing.length) throw new BundleIncompleteError(missing);

  const cited = new Set<number>();
  for (const f of findings) {
    const ids = Array.isArray(f.meta.evidenceEventIds) ? (f.meta.evidenceEventIds as number[]) : [];
    for (const id of ids) cited.add(id);
  }
  const eventById = new Map(events.list(run.id).map((e) => [e.id, e]));
  const citations = [...cited]
    .sort((a, b) => a - b)
    .map((eventId) => {
      const event = eventById.get(eventId);
      const claim = event ? `${event.type}: ${JSON.stringify(event.payload).slice(0, 140)}` : `event ${eventId}`;
      return { eventId, claim };
    });

  const toolEvents = events.list(run.id).filter((e) => e.type === "tool_resolved");
  const tools = toolEvents.map((e) => ({
    handle: String(e.payload.handle ?? ""),
    name: String(e.payload.name ?? ""),
    endpoint: e.payload.endpoint != null ? String(e.payload.endpoint) : null,
    status: String(e.payload.status ?? "unknown"),
  }));

  const rootCause = findings.map((f) => f.content).join("\n\n");

  const partial: Omit<ProofBundle, "attestation"> = {
    runId: run.id,
    ticketId: ticket.id,
    title: ticket.title,
    rootCause,
    citations,
    failingTest: {
      name: String(failing!.meta.failedTests && Array.isArray(failing!.meta.failedTests) ? (failing!.meta.failedTests as string[])[0] : failing!.name),
      path: String(failing!.meta.testFile ?? failing!.name),
      exitCode: Number(failing!.meta.exitCode ?? 1),
      output: failing!.content,
      artifactId: failing!.id,
    },
    patch: { diff: patch!.content, artifactId: patch!.id },
    passingTest: {
      name: String(passing!.meta.passedTests && Array.isArray(passing!.meta.passedTests) ? (passing!.meta.passedTests as string[])[0] : passing!.name),
      path: String(passing!.meta.testFile ?? passing!.name),
      exitCode: Number(passing!.meta.exitCode ?? 0),
      output: passing!.content,
      artifactId: passing!.id,
    },
    environment: {
      boxId: run.boxId,
      boxUrl: run.boxUrl,
      probes: probes.list(run.id).map((p) => ({ id: p.id, sandboxId: p.sandboxId, provider: p.provider, command: p.command, status: p.status })),
      tools,
    },
    model: run.model,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
  };
  return { ...partial, attestation: attest(partial) };
}
