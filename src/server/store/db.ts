import { createRequire } from "node:module";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

export type Db = import("node:sqlite").DatabaseSync;

// Loaded through require so bundlers (Vite/Vitest) do not try to resolve the
// node:sqlite builtin at transform time.
const require = createRequire(import.meta.url);
const { DatabaseSync } = require("node:sqlite") as typeof import("node:sqlite");

const SCHEMA_PATH = fileURLToPath(new URL("./schema.sql", import.meta.url));

export function openDb(path: string): Db {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(readFileSync(SCHEMA_PATH, "utf8"));
  return db;
}

export function nowIso(): string {
  return new Date().toISOString();
}
