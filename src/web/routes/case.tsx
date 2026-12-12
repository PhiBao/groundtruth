import { useEffect, useState } from "react";
import type { Artifact, ProviderHealth, Run, Ticket } from "@shared/types";
import { api } from "../lib/api";
import { navigate } from "../lib/router";
import { useRunStream } from "../hooks/useRunStream";
import { StageRail } from "../components/stageRail";
import { Timeline } from "../components/timeline";
import { StatusChip, Stamp } from "../components/chip";
import { EvidenceSidebar } from "../components/evidenceSidebar";
import { ProofPanel } from "../components/proofPanel";
import { ToolsDrawer } from "../components/toolsDrawer";
import { MachineDrawer } from "../components/machineDrawer";
import { ErrorBanner } from "../components/banners";

export function Case({ id }: { id: string }) {
  const stream = useRunStream(id);
  const [run, setRun] = useState<Run | null>(null);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [artifacts, setArtifacts] = useState<Artifact[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [follow, setFollow] = useState(true);
  const [drawer, setDrawer] = useState(false);
  const [machineOpen, setMachineOpen] = useState(false);
  const [providers, setProviders] = useState<ProviderHealth[]>([]);

  useEffect(() => {
    api
      .health()
      .then((h) => setProviders(h.providers))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    setRun(null);
    setTicket(null);
    setArtifacts([]);
    setError(null);
    api
      .run(id)
      .then(async (r) => {
        setRun(r);
        setTicket(await api.ticket(r.ticketId));
      })
      .catch((e) => setError((e as Error).message));
  }, [id]);

  const artifactEvents = stream.events.filter((e) => e.type === "artifact").length;
  useEffect(() => {
    api
      .artifacts(id)
      .then((r) => setArtifacts(r.artifacts))
      .catch(() => undefined);
  }, [id, artifactEvents]);

  const finished = stream.events.some((e) => e.type === "run_finished");
  useEffect(() => {
    if (!finished) return;
    api
      .run(id)
      .then(setRun)
      .catch(() => undefined);
  }, [finished, id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "t") setDrawer((d) => !d);
      if (e.key === "m") setMachineOpen((m) => !m);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const reproduced = stream.events.some((e) => e.type === "artifact" && e.payload.kind === "failing_test");
  const verified = run?.status === "succeeded";

  if (error) {
    return (
      <div className="banner red" role="alert">
        {error}
      </div>
    );
  }

  return (
    <>
      <div className="case-head">
        <div>
          <div className="eyebrow">
            Case {id} {ticket ? `· ${ticket.id} · ${ticket.service}` : ""}
          </div>
          <h1 className="title">{ticket ? ticket.title : "Loading case…"}</h1>
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          {verified ? <Stamp kind="green">Verified</Stamp> : reproduced ? <Stamp kind="red">Reproduced</Stamp> : null}
          {run ? <StatusChip status={run.status} /> : null}
          {run && (run.status === "succeeded" || run.status === "failed") && ticket ? (
            <button
              className="btn ghost small"
              onClick={async () => {
                try {
                  const next = await api.startRun(ticket.id);
                  navigate(`/cases/${next.id}`);
                } catch (e) {
                  setError((e as Error).message);
                }
              }}
              title="Start a fresh investigation for this report"
            >
              Run again
            </button>
          ) : null}
          <button className="btn ghost small" onClick={() => setMachineOpen(true)} title="Reproduction machine (M)">
            Machine
          </button>
          <button className="btn ghost small" onClick={() => setDrawer(true)} title="Wellknown tools (T)">
            Tools
          </button>
          {run?.status === "running" ? (
            <button
              className="btn ghost small"
              onClick={async () => {
                try {
                  await api.cancelRun(id);
                  setRun(await api.run(id));
                } catch (e) {
                  setError((e as Error).message);
                }
              }}
              title="Stop this investigation"
            >
              Cancel
            </button>
          ) : null}
        </div>
      </div>

      {ticket ? (
        <div className="report-block" style={{ marginBottom: 24 }}>
          <div className="label">
            <span className="eyebrow">The report</span>
            <span className="meta">{ticket.severity} severity</span>
          </div>
          <pre className="report-text">{ticket.body}</pre>
        </div>
      ) : null}

      <StageRail events={stream.events} status={run?.status} />

      {run?.status === "failed" ? <ErrorBanner message={run.error ?? "The run failed."} /> : null}
      {stream.error ? <ErrorBanner message={`Stream error: ${stream.error}`} /> : null}

      <div className="case-grid">
        <div>
          {verified ? <ProofPanel artifacts={artifacts} onOpenProof={() => navigate(`/cases/${id}/proof`)} /> : null}
          <Timeline events={stream.events} follow={follow} onFollowChange={setFollow} loading={stream.loading} />
          {verified ? null : <ProofPanel artifacts={artifacts} onOpenProof={() => navigate(`/cases/${id}/proof`)} />}
        </div>
        <aside className="side" aria-label="Evidence">
          <EvidenceSidebar run={run} events={stream.events} artifacts={artifacts} connected={stream.connected} providers={providers} />
        </aside>
      </div>

      <ToolsDrawer open={drawer} onClose={() => setDrawer(false)} />
      <MachineDrawer open={machineOpen} onClose={() => setMachineOpen(false)} runId={id} />
    </>
  );
}
