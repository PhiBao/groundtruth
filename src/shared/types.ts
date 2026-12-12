export type Stage = "setup" | "reproduce" | "localize" | "fix" | "verify" | "report";

export const STAGES: Stage[] = ["setup", "reproduce", "localize", "fix", "verify", "report"];

export type RunStatus = "queued" | "running" | "succeeded" | "failed";

export type EventType =
  | "run_started"
  | "stage_started"
  | "stage_done"
  | "stage_failed"
  | "command"
  | "output"
  | "hypothesis"
  | "finding"
  | "artifact"
  | "probe_started"
  | "probe_finished"
  | "tool_resolved"
  | "box_ready"
  | "warning"
  | "error"
  | "run_finished";

export const EVENT_TYPES: EventType[] = [
  "run_started",
  "stage_started",
  "stage_done",
  "stage_failed",
  "command",
  "output",
  "hypothesis",
  "finding",
  "artifact",
  "probe_started",
  "probe_finished",
  "tool_resolved",
  "box_ready",
  "warning",
  "error",
  "run_finished",
];

export type Severity = "low" | "medium" | "high";

export type ProviderName = "model" | "box" | "probe" | "discovery";

export interface ProviderHealth {
  name: ProviderName;
  available: boolean;
  detail: string;
}

export interface Ticket {
  id: string;
  title: string;
  body: string;
  service: string;
  severity: Severity;
  createdAt: string;
  seeded: boolean;
}

export interface Run {
  id: string;
  ticketId: string;
  status: RunStatus;
  stage: Stage | null;
  model: string;
  boxId: string | null;
  boxUrl: string | null;
  summary: string | null;
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface RunEvent {
  id: number;
  runId: string;
  seq: number;
  ts: string;
  type: EventType;
  payload: Record<string, unknown>;
}

export type ArtifactKind = "failing_test" | "patch" | "passing_test" | "finding" | "log" | "bundle";

export interface Artifact {
  id: string;
  runId: string;
  kind: ArtifactKind;
  name: string;
  content: string;
  meta: Record<string, unknown>;
  createdAt: string;
}

export interface Probe {
  id: string;
  runId: string;
  sandboxId: string;
  provider: string | null;
  command: string;
  exitCode: number | null;
  output: string;
  status: "running" | "succeeded" | "failed" | "destroyed";
  createdAt: string;
  finishedAt: string | null;
}

export interface BundleCitation {
  eventId: number;
  claim: string;
}

export interface ToolRecord {
  handle: string;
  name: string;
  kind: string;
  status: string;
  summary: string;
  endpoint: string | null;
  lastObservedOkAt: string | null;
}

export interface MachineSnapshot {
  running: boolean;
  boxId: string | null;
  serviceUrl: string | null;
  files: string;
  serviceLog: string;
  gitStatus: string;
}

export interface TestExhibit {
  name: string;
  path: string;
  exitCode: number;
  output: string;
  artifactId: string;
}

export interface ProofBundle {
  runId: string;
  ticketId: string;
  title: string;
  rootCause: string;
  citations: BundleCitation[];
  failingTest: TestExhibit;
  patch: { diff: string; artifactId: string };
  passingTest: TestExhibit;
  environment: {
    boxId: string | null;
    boxUrl: string | null;
    probes: Array<{ id: string; sandboxId: string; provider: string | null; command: string; status: string }>;
    tools: Array<{ handle: string; name: string; endpoint: string | null; status: string }>;
  };
  model: string;
  startedAt: string;
  finishedAt: string | null;
  attestation: string;
}
