import type { Run, RunEvent } from "@shared/types";
import type { Artifact, ProviderHealth } from "@shared/types";
import { ProviderStatus } from "./banners";

function scrollToEvent(id: number) {
  document.getElementById(`event-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
}

export function EvidenceSidebar({
  run,
  events,
  artifacts,
  connected,
  providers,
}: {
  run: Run | null;
  events: RunEvent[];
  artifacts: Artifact[];
  connected: boolean;
  providers: ProviderHealth[];
}) {
  const probeEvents = events.filter((e) => e.type === "probe_started" || e.type === "probe_finished");
  const toolEvents = events.filter((e) => e.type === "tool_resolved");
  const exhibits = events.filter((e) => e.type === "artifact");

  return (
    <>
      <section className="side-card">
        <h3>Environment</h3>
        <div className="side-body">
          <div className="kv">
            <span className="k">Box</span>
            <span className="v mono">{run?.boxId ?? "pending"}</span>
          </div>
          {run?.boxUrl ? (
            <div className="kv">
              <span className="k">URL</span>
              <span className="v mono">
                <a href={run.boxUrl} target="_blank" rel="noreferrer">
                  open box
                </a>
              </span>
            </div>
          ) : null}
          <div className="kv">
            <span className="k">Stream</span>
            <span className="v">
              <span className={`dot ${connected ? "live" : "warn"}`} />
              {connected ? "live" : "reconnecting"}
            </span>
          </div>
          <div className="kv">
            <span className="k">Probes</span>
            <span className="v mono">{probeEvents.length ? `${probeEvents.length} events` : "none yet"}</span>
          </div>
          {providers.length ? (
            <div style={{ paddingTop: 8 }}>
              <ProviderStatus providers={providers} />
            </div>
          ) : null}
        </div>
      </section>

      <section className="side-card">
        <h3>Tools · Wellknown</h3>
        <div className="side-body">
          {toolEvents.length === 0 ? (
            <p className="meta" style={{ margin: 0 }}>
              No tools resolved yet.
            </p>
          ) : (
            toolEvents.map((e) => (
              <div className="kv" key={e.id}>
                <span className="k">{String(e.payload.name ?? "tool")}</span>
                <span className="v">
                  <span className={`dot ${e.payload.status === "live" ? "live" : "warn"}`} />
                  {String(e.payload.status ?? "unknown")}
                </span>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="side-card">
        <h3>Exhibits</h3>
        <div className="side-body">
          {exhibits.length === 0 ? (
            <p className="meta" style={{ margin: 0 }}>
              No exhibits yet.
            </p>
          ) : (
            exhibits.map((e) => (
              <div className="exhibit" key={e.id}>
                <button onClick={() => scrollToEvent(e.id)}>
                  {String(e.payload.kind)} · {String(e.payload.name)}
                </button>
                <span className="meta">{e.payload.exitCode !== undefined ? `exit ${String(e.payload.exitCode)}` : ""}</span>
              </div>
            ))
          )}
          {artifacts.length ? <div className="meta" style={{ marginTop: 8 }}>{artifacts.length} artifacts on record</div> : null}
        </div>
      </section>
    </>
  );
}
