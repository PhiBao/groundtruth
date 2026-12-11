import type { Run, RunEvent, RunStatus, Stage, EventType, Probe } from "../../shared/types.js";
import { nowIso, type Db } from "./db.js";

interface RunRow {
  id: string;
  ticket_id: string;
  status: RunStatus;
  stage: Stage | null;
  model: string;
  box_id: string | null;
  box_url: string | null;
  summary: string | null;
  error: string | null;
  started_at: string;
  finished_at: string | null;
}

interface EventRow {
  id: number;
  run_id: string;
  seq: number;
  ts: string;
  type: EventType;
  payload: string;
}

interface ProbeRow {
  id: string;
  run_id: string;
  sandbox_id: string;
  provider: string | null;
  command: string;
  exit_code: number | null;
  output: string;
  status: Probe["status"];
  created_at: string;
  finished_at: string | null;
}

function toRun(row: RunRow): Run {
  return {
    id: row.id,
    ticketId: row.ticket_id,
    status: row.status,
    stage: row.stage,
    model: row.model,
    boxId: row.box_id,
    boxUrl: row.box_url,
    summary: row.summary,
    error: row.error,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
  };
}

function toEvent(row: EventRow): RunEvent {
  return {
    id: row.id,
    runId: row.run_id,
    seq: row.seq,
    ts: row.ts,
    type: row.type,
    payload: JSON.parse(row.payload) as Record<string, unknown>,
  };
}

function toProbe(row: ProbeRow): Probe {
  return {
    id: row.id,
    runId: row.run_id,
    sandboxId: row.sandbox_id,
    provider: row.provider,
    command: row.command,
    exitCode: row.exit_code,
    output: row.output,
    status: row.status,
    createdAt: row.created_at,
    finishedAt: row.finished_at,
  };
}

export function runRepo(db: Db) {
  return {
    create(input: { id: string; ticketId: string; model: string }): Run {
      db.prepare(
        "INSERT INTO runs (id, ticket_id, status, stage, model, started_at) VALUES (?, ?, 'queued', NULL, ?, ?)",
      ).run(input.id, input.ticketId, input.model, nowIso());
      return this.get(input.id) as Run;
    },
    get(id: string): Run | null {
      const row = db.prepare("SELECT * FROM runs WHERE id = ?").get(id) as unknown as RunRow | undefined;
      return row ? toRun(row) : null;
    },
    list(): Run[] {
      const rows = db.prepare("SELECT * FROM runs ORDER BY started_at DESC").all() as unknown as RunRow[];
      return rows.map(toRun);
    },
    update(id: string, patch: Partial<Pick<Run, "status" | "stage" | "boxId" | "boxUrl" | "summary" | "error" | "finishedAt">>): void {
      const sets: string[] = [];
      const values: Array<string | null> = [];
      if (patch.status !== undefined) (sets.push("status = ?"), values.push(patch.status));
      if (patch.stage !== undefined) (sets.push("stage = ?"), values.push(patch.stage));
      if (patch.boxId !== undefined) (sets.push("box_id = ?"), values.push(patch.boxId));
      if (patch.boxUrl !== undefined) (sets.push("box_url = ?"), values.push(patch.boxUrl));
      if (patch.summary !== undefined) (sets.push("summary = ?"), values.push(patch.summary));
      if (patch.error !== undefined) (sets.push("error = ?"), values.push(patch.error));
      if (patch.finishedAt !== undefined) (sets.push("finished_at = ?"), values.push(patch.finishedAt));
      if (!sets.length) return;
      values.push(id);
      db.prepare(`UPDATE runs SET ${sets.join(", ")} WHERE id = ?`).run(...values);
    },
    active(): Run | null {
      const row = db.prepare("SELECT * FROM runs WHERE status IN ('queued','running') ORDER BY started_at DESC LIMIT 1").get() as unknown as RunRow | undefined;
      return row ? toRun(row) : null;
    },
  };
}

export function eventRepo(db: Db) {
  return {
    append(runId: string, type: EventType, payload: Record<string, unknown>): RunEvent {
      const next = db.prepare("SELECT COALESCE(MAX(seq), 0) + 1 AS seq FROM events WHERE run_id = ?").get(runId) as unknown as { seq: number };
      const ts = nowIso();
      const result = db
        .prepare("INSERT INTO events (run_id, seq, ts, type, payload) VALUES (?, ?, ?, ?, ?)")
        .run(runId, next.seq, ts, type, JSON.stringify(payload));
      return { id: Number(result.lastInsertRowid), runId, seq: next.seq, ts, type, payload };
    },
    list(runId: string, afterSeq = 0): RunEvent[] {
      const rows = db
        .prepare("SELECT * FROM events WHERE run_id = ? AND seq > ? ORDER BY seq ASC")
        .all(runId, afterSeq) as unknown as EventRow[];
      return rows.map(toEvent);
    },
  };
}

export function probeRepo(db: Db) {
  return {
    create(input: { id: string; runId: string; sandboxId: string; provider: string | null; command: string }): Probe {
      db.prepare(
        "INSERT INTO probes (id, run_id, sandbox_id, provider, command, status, created_at) VALUES (?, ?, ?, ?, ?, 'running', ?)",
      ).run(input.id, input.runId, input.sandboxId, input.provider, input.command, nowIso());
      return this.get(input.id) as Probe;
    },
    get(id: string): Probe | null {
      const row = db.prepare("SELECT * FROM probes WHERE id = ?").get(id) as unknown as ProbeRow | undefined;
      return row ? toProbe(row) : null;
    },
    list(runId: string): Probe[] {
      const rows = db.prepare("SELECT * FROM probes WHERE run_id = ? ORDER BY created_at ASC").all(runId) as unknown as ProbeRow[];
      return rows.map(toProbe);
    },
    finish(id: string, patch: { exitCode: number | null; output: string; status: Probe["status"] }): void {
      db.prepare("UPDATE probes SET exit_code = ?, output = ?, status = ?, finished_at = ? WHERE id = ?").run(
        patch.exitCode,
        patch.output,
        patch.status,
        nowIso(),
        id,
      );
    },
  };
}

export type RunRepo = ReturnType<typeof runRepo>;
export type EventRepo = ReturnType<typeof eventRepo>;
export type ProbeRepo = ReturnType<typeof probeRepo>;
