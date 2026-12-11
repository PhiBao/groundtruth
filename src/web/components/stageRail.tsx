import type { RunEvent, RunStatus, Stage } from "@shared/types";
import { STAGES } from "@shared/types";

const TITLES: Record<Stage, string> = {
  setup: "Setup",
  reproduce: "Reproduce",
  localize: "Localize",
  fix: "Fix",
  verify: "Verify",
  report: "Report",
};

export type StageState = "pending" | "active" | "done" | "failed";

export function stageStates(events: RunEvent[], status?: RunStatus): Record<Stage, StageState> {
  const done = new Set(events.filter((e) => e.type === "stage_done").map((e) => String(e.payload.stage)));
  const started = events.filter((e) => e.type === "stage_started").map((e) => String(e.payload.stage));
  const active = [...started].reverse().find((s) => !done.has(s));
  const states = {} as Record<Stage, StageState>;
  for (const s of STAGES) {
    states[s] = done.has(s) ? "done" : s === active ? (status === "failed" ? "failed" : "active") : "pending";
  }
  return states;
}

export function StageRail({ events, status }: { events: RunEvent[]; status?: RunStatus }) {
  const states = stageStates(events, status);
  return (
    <nav className="stage-rail" aria-label="Investigation stages">
      {STAGES.map((s, i) => (
        <div key={s} className={`stage ${states[s]}`} aria-current={states[s] === "active" ? "step" : undefined}>
          <span className="num">{String(i + 1).padStart(2, "0")}</span>
          {TITLES[s]}
          {states[s] === "done" ? " ✓" : states[s] === "failed" ? " ✕" : ""}
        </div>
      ))}
    </nav>
  );
}
