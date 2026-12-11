import { useState } from "react";
import type { EventType, RunEvent } from "@shared/types";
import { clockTime } from "../lib/format";

const GLYPHS: Record<EventType, string> = {
  run_started: "▶",
  stage_started: "▸",
  stage_done: "✓",
  stage_failed: "✕",
  command: "›",
  output: "#",
  hypothesis: "?",
  finding: "!",
  artifact: "+",
  probe_started: "◌",
  probe_finished: "◉",
  tool_resolved: "⌘",
  box_ready: "▣",
  warning: "!",
  error: "!",
  run_finished: "■",
};

function str(v: unknown): string {
  return v === null || v === undefined ? "" : String(v);
}

function ExitBadge({ code }: { code: unknown }) {
  const n = Number(code);
  if (Number.isNaN(n)) return null;
  return <span className={`exit ${n === 0 ? "good" : "bad"}`}>exit {n}</span>;
}

export function EventRow({ event }: { event: RunEvent }) {
  const [open, setOpen] = useState(false);
  const p = event.payload;

  let body: React.ReactNode = null;
  let details: React.ReactNode = null;

  switch (event.type) {
    case "command":
      body = (
        <p className="line mono" style={{ fontSize: 12 }}>
          $ {str(p.cmd ?? p.tool)} {Array.isArray(p.args) ? (p.args as string[]).join(" ") : ""}
        </p>
      );
      break;
    case "output": {
      const stdout = str(p.stdout);
      const stderr = str(p.stderr);
      const combined = `${stdout}${stderr ? `\n${stderr}` : ""}`.trim();
      const long = combined.length > 1200;
      body = (
        <>
          <div className="term-head">
            <span>output{str(p.step) ? ` · ${str(p.step)}` : ""}</span>
            <ExitBadge code={p.exitCode} />
          </div>
          <pre className="term">{long && !open ? `${combined.slice(0, 1200)}\n…` : combined || "(no output)"}</pre>
          {long ? (
            <button className="expand" onClick={() => setOpen(!open)}>
              {open ? "collapse" : `expand ${combined.length} chars`}
            </button>
          ) : null}
        </>
      );
      break;
    }
    case "hypothesis":
      body = <p className="line" style={{ fontStyle: "italic" }}>{str(p.text)}</p>;
      break;
    case "finding":
      body = (
        <p className="line">
          {str(p.claim)}{" "}
          {Array.isArray(p.evidenceEventIds)
            ? (p.evidenceEventIds as number[]).map((id) => (
                <span className="cite" key={id}>
                  E{id}
                </span>
              ))
            : null}
        </p>
      );
      break;
    case "artifact":
      body = (
        <p className="line mono" style={{ fontSize: 12 }}>
          {str(p.kind)} · {str(p.name)} <span className="cite">{str(p.artifactId)}</span>
        </p>
      );
      break;
    case "warning":
      body = <p className="line">{str(p.reason)}</p>;
      break;
    case "error":
      body = <p className="line">{str(p.message)}</p>;
      break;
    case "stage_started":
      body = <p className="line mono" style={{ fontSize: 12 }}>entering {str(p.stage)}</p>;
      break;
    case "stage_done":
      body = <p className="line">{str(p.stage)} complete - {str(p.reason)}</p>;
      break;
    case "box_ready":
      body = <p className="line mono" style={{ fontSize: 12 }}>box {str(p.boxId)} ready ({str(p.image)})</p>;
      break;
    case "probe_started":
      body = <p className="line mono" style={{ fontSize: 12 }}>probe sandbox {str(p.sandboxId)} ({str(p.provider)})</p>;
      break;
    case "probe_finished":
      body = <p className="line mono" style={{ fontSize: 12 }}>probe {str(p.status)} <ExitBadge code={p.exitCode} /></p>;
      break;
    case "tool_resolved":
      body = <p className="line mono" style={{ fontSize: 12 }}>tool {str(p.name)} · {str(p.status)}</p>;
      break;
    case "run_started":
      body = <p className="line">run started</p>;
      break;
    case "run_finished":
      body = (
        <p className="line">
          run {str(p.status)} {str(p.error) ? `- ${str(p.error)}` : ""}
        </p>
      );
      break;
    default:
      body = <p className="line mono" style={{ fontSize: 12 }}>{JSON.stringify(p).slice(0, 300)}</p>;
  }

  if (Object.keys(p).length > 2 && event.type !== "output") {
    details = (
      <>
        <button className="expand" onClick={() => setOpen(!open)}>
          {open ? "hide payload" : "payload"}
        </button>
        {open ? <pre className="term">{JSON.stringify(p, null, 2)}</pre> : null}
      </>
    );
  }

  return (
    <div className={`event ${event.type}`} id={`event-${event.id}`}>
      <span className="ts">{clockTime(event.ts)}</span>
      <span className="glyph" aria-hidden="true">
        {GLYPHS[event.type] ?? "·"}
      </span>
      <div className="body">
        {body}
        {details}
      </div>
    </div>
  );
}
