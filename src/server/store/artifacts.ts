import { randomUUID } from "node:crypto";
import type { Artifact, ArtifactKind } from "../../shared/types.js";
import { nowIso, type Db } from "./db.js";

interface ArtifactRow {
  id: string;
  run_id: string;
  kind: ArtifactKind;
  name: string;
  content: string;
  meta: string;
  created_at: string;
}

function toArtifact(row: ArtifactRow): Artifact {
  return {
    id: row.id,
    runId: row.run_id,
    kind: row.kind,
    name: row.name,
    content: row.content,
    meta: JSON.parse(row.meta) as Record<string, unknown>,
    createdAt: row.created_at,
  };
}

export function artifactRepo(db: Db) {
  return {
    create(input: { runId: string; kind: ArtifactKind; name: string; content: string; meta?: Record<string, unknown> }): Artifact {
      const id = `art_${randomUUID().slice(0, 8)}`;
      db.prepare(
        "INSERT INTO artifacts (id, run_id, kind, name, content, meta, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).run(id, input.runId, input.kind, input.name, input.content, JSON.stringify(input.meta ?? {}), nowIso());
      return this.get(id) as Artifact;
    },
    get(id: string): Artifact | null {
      const row = db.prepare("SELECT * FROM artifacts WHERE id = ?").get(id) as unknown as ArtifactRow | undefined;
      return row ? toArtifact(row) : null;
    },
    list(runId: string): Artifact[] {
      const rows = db.prepare("SELECT * FROM artifacts WHERE run_id = ? ORDER BY created_at ASC").all(runId) as unknown as ArtifactRow[];
      return rows.map(toArtifact);
    },
    latest(runId: string, kind: ArtifactKind): Artifact | null {
      const row = db
        .prepare("SELECT * FROM artifacts WHERE run_id = ? AND kind = ? ORDER BY created_at DESC, rowid DESC LIMIT 1")
        .get(runId, kind) as unknown as ArtifactRow | undefined;
      return row ? toArtifact(row) : null;
    },
  };
}

export type ArtifactRepo = ReturnType<typeof artifactRepo>;
