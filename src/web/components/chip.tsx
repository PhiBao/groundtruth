import type { RunStatus } from "@shared/types";

const LABELS: Record<RunStatus | "open", { label: string; className: string }> = {
  open: { label: "Open", className: "" },
  queued: { label: "Queued", className: "running" },
  running: { label: "Running", className: "running" },
  succeeded: { label: "Proven", className: "proven" },
  failed: { label: "Failed", className: "failed" },
};

export function StatusChip({ status }: { status: RunStatus | "open" }) {
  const s = LABELS[status];
  return <span className={`chip ${s.className}`}>{s.label}</span>;
}

export function Stamp({ kind, children }: { kind: "red" | "green" | "amber"; children: React.ReactNode }) {
  return <span className={`stamp ${kind}`}>{children}</span>;
}
