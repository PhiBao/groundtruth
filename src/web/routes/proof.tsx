import { useEffect, useState } from "react";
import type { ProofBundle } from "@shared/types";
import { api } from "../lib/api";
import { Diff } from "../components/diff";

function Exhibit({
  label,
  name,
  path,
  exitCode,
  output,
  tone,
}: {
  label: string;
  name: string;
  path: string;
  exitCode: number;
  output: string;
  tone: "red" | "green";
}) {
  return (
    <section>
      <div className="section-label">{label}</div>
      <div className={`exhibit-panel ${tone}`} style={{ border: "1px solid var(--rule)", borderLeftWidth: 4 }}>
        <div className="exhibit-title">
          <span className="meta">
            {path} · {name}
          </span>
          <span className={`exit ${tone === "green" ? "good" : "bad"}`}>exit {exitCode}</span>
        </div>
        <pre className="term" style={{ margin: 12, maxHeight: 320 }}>{output}</pre>
      </div>
    </section>
  );
}

export function Proof({ id }: { id: string }) {
  const [bundle, setBundle] = useState<ProofBundle | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .bundle(id)
      .then(setBundle)
      .catch(async (e) => {
        // A run in progress has no bundle yet; say so plainly.
        setError((e as Error).message);
      });
  }, [id]);

  if (error) {
    return (
      <>
        <div className="eyebrow">Proof</div>
        <h1 className="title">No case file yet.</h1>
        <p className="lead">{error}</p>
        <a className="btn ghost" href={`/cases/${id}`}>
          Back to the case
        </a>
      </>
    );
  }
  if (!bundle) return <div className="skeleton" style={{ margin: 0 }} />;

  const download = () => {
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${bundle.ticketId}-proof.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <article className="case-file">
      <header className="case-file-head">
        <div>
          <div className="eyebrow">
            Proof · {bundle.ticketId} · {bundle.runId}
          </div>
          <h1 className="title">{bundle.title}</h1>
          <div className="meta" style={{ marginTop: 8 }}>
            {bundle.model} · started {new Date(bundle.startedAt).toUTCString()}
          </div>
        </div>
        <span className="stamp green">Verified</span>
      </header>

      <div className="section-label">Summary</div>
      <p className="summary-text">{bundle.rootCause}</p>
      <div style={{ marginTop: 16 }}>
        {bundle.citations.map((c) => (
          <div key={c.eventId} className="meta" style={{ padding: "3px 0" }}>
            <span className="cite">E{c.eventId}</span> {c.claim}
          </div>
        ))}
      </div>

      <Exhibit
        label="Exhibit A - failing test"
        name={bundle.failingTest.name}
        path={bundle.failingTest.path}
        exitCode={bundle.failingTest.exitCode}
        output={bundle.failingTest.output}
        tone="red"
      />

      <section>
        <div className="section-label">Exhibit B - patch</div>
        <div className="meta" style={{ marginBottom: 6 }}>Source changes only; the reproduction test is exhibited above and below.</div>
        <Diff text={bundle.patch.diff} />
      </section>

      <Exhibit
        label="Exhibit C - passing test"
        name={bundle.passingTest.name}
        path={bundle.passingTest.path}
        exitCode={bundle.passingTest.exitCode}
        output={bundle.passingTest.output}
        tone="green"
      />

      <div className="section-label">Environment</div>
      <div className="paper-form" style={{ position: "static", boxShadow: "none" }}>
        <div className="kv">
          <span className="k">BoxLite box</span>
          <span className="v mono">
            {bundle.environment.boxId ?? "n/a"}
            {bundle.environment.boxUrl ? (
              <>
                {" · "}
                <a href={bundle.environment.boxUrl} target="_blank" rel="noreferrer">
                  {bundle.environment.boxUrl}
                </a>
              </>
            ) : null}
          </span>
        </div>
        <div className="kv">
          <span className="k">Sandcovery probes</span>
          <span className="v mono">{bundle.environment.probes.length ? bundle.environment.probes.map((p) => `${p.sandboxId} (${p.provider ?? "?"})`).join(", ") : "none in this run"}</span>
        </div>
        <div className="kv">
          <span className="k">Wellknown tools</span>
          <span className="v mono">{bundle.environment.tools.length ? bundle.environment.tools.map((t) => t.handle).join(", ") : "none in this run"}</span>
        </div>
      </div>

      <footer className="case-file-foot">
        <div className="hash">
          attestation · sha256 {bundle.attestation}
          <br />
          Every claim cites an executed event. The hash covers the bundle: a changed byte changes the hash.
        </div>
        <button className="btn ghost small" onClick={download}>
          Export JSON
        </button>
      </footer>
    </article>
  );
}
