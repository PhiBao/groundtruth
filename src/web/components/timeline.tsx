import { useEffect, useRef } from "react";
import type { RunEvent } from "@shared/types";
import { EventRow } from "./eventRow";

export function Timeline({
  events,
  follow,
  onFollowChange,
  loading,
}: {
  events: RunEvent[];
  follow: boolean;
  onFollowChange: (follow: boolean) => void;
  loading: boolean;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const programmatic = useRef(false);

  useEffect(() => {
    const el = scroller.current;
    if (!el || !follow) return;
    programmatic.current = true;
    el.scrollTop = el.scrollHeight;
    requestAnimationFrame(() => {
      programmatic.current = false;
    });
  }, [events.length, follow]);

  const groups: Array<{ stage: string; items: RunEvent[] }> = [];
  for (const e of events) {
    if (e.type === "stage_started") groups.push({ stage: String(e.payload.stage), items: [e] });
    else {
      if (!groups.length) groups.push({ stage: "setup", items: [] });
      groups[groups.length - 1]!.items.push(e);
    }
  }

  return (
    <section className="timeline" aria-label="Agent timeline">
      <div className="timeline-head">
        <span className="eyebrow">Timeline</span>
        <button
          className="btn ghost small"
          onClick={() => onFollowChange(!follow)}
          aria-pressed={follow}
          title="Auto-scroll to new events"
        >
          {follow ? "following" : "follow"}
        </button>
      </div>
      <div
        ref={scroller}
        style={{ maxHeight: "62vh", overflowY: "auto" }}
        aria-live="polite"
        aria-relevant="additions"
        onScroll={() => {
          if (programmatic.current) return;
          const el = scroller.current;
          if (!el) return;
          const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
          onFollowChange(atBottom);
        }}
      >
        {loading ? <div className="skeleton" /> : null}
        {!loading && events.length === 0 ? (
          <div className="empty">
            <div className="big">No events yet.</div>
            <p>The agent's first steps will appear here.</p>
          </div>
        ) : null}
        {groups.map((g, i) => (
          <div className="stage-group" key={`${g.stage}-${i}`}>
            <div className="stage-group-label">{g.stage}</div>
            {g.items.map((e) => (
              <EventRow key={e.id} event={e} />
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
