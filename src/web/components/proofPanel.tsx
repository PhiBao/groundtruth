import { useState } from "react";
import type { Artifact } from "@shared/types";
import { Diff } from "./diff";

type Tab = "fail" | "patch" | "pass";

function latest(artifacts: Artifact[], kind: Artifact["kind"]): Artifact | undefined {
  return [...artifacts].reverse().find((a) => a.kind === kind);
}

export function ProofPanel({
  artifacts,
  onOpenProof,
}: {
  artifacts: Artifact[];
  onOpenProof: () => void;
}) {
  const failing = latest(artifacts, "failing_test");
  const patch = latest(artifacts, "patch");
  const passing = latest(artifacts, "passing_test");
  const bundle = latest(artifacts, "bundle");
  const [tab, setTab] = useState<Tab>("fail");

  if (!failing) return null;

  const tabs: Array<{ key: Tab; label: string; disabled: boolean }> = [
    { key: "fail", label: "Exhibit A · failing test", disabled: false },
    { key: "patch", label: "Exhibit B · patch", disabled: !patch },
    { key: "pass", label: "Exhibit C · passing test", disabled: !passing },
  ];

  const exhibit = tab === "fail" ? failing : tab === "patch" ? patch : passing;
  const exitCode = exhibit ? Number(exhibit.meta.exitCode) : NaN;
  const failedName = Array.isArray(failing.meta.failedTests) ? String(failing.meta.failedTests[0]) : failing.name;
  const copy = (text: string) => navigator.clipboard?.writeText(text).catch(() => undefined);

  return (
    <section className="proof" aria-label="Proof bundle">
      <div className="proof-head">
        <div>
          <span className="eyebrow">Proof bundle</span>
          <div style={{ fontFamily: "var(--serif)", fontSize: 22, lineHeight: 1.2 }}>{failedName}</div>
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          {passing ? <span className="stamp green">Verified</span> : <span className="stamp red">Reproduced</span>}
          <button className="btn ghost small" onClick={onOpenProof} disabled={!bundle} title={bundle ? "Open the case file" : "Available when the bundle is assembled"}>
            Case file
          </button>
        </div>
      </div>
      <div className="flip">
        <span>{String(failing.meta.testFile ?? failing.name)}</span>
        <span className="arrow">→</span>
        <span className="exit bad">exit {String(failing.meta.exitCode ?? 1)}</span>
        <span className="arrow">→</span>
        {passing ? <span className="exit good">exit {String(passing.meta.exitCode ?? 0)}</span> : <span className="exit">pending</span>}
      </div>
      <div className="proof-tabs" role="tablist" aria-label="Proof exhibits">
        {tabs.map((t) => (
          <button
            key={t.key}
            role="tab"
            id={`proof-tab-${t.key}`}
            aria-selected={tab === t.key}
            aria-controls="proof-panel"
            className="proof-tab"
            disabled={t.disabled}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="proof-body" id="proof-panel" role="tabpanel" aria-labelledby={`proof-tab-${tab}`}>
        {exhibit ? (
          <div className={`exhibit-panel ${exitCode === 0 ? "green" : "red"}`}>
            <div className="exhibit-title">
              <span className="meta">
                {exhibit.name} · {exhibit.id}
              </span>
              <span style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <span className={`exit ${exitCode === 0 ? "good" : "bad"}`}>exit {Number.isNaN(exitCode) ? "?" : exitCode}</span>
                <button className="expand" onClick={() => copy(exhibit.content)}>
                  copy
                </button>
              </span>
            </div>
            {tab === "patch" ? <Diff text={exhibit.content} /> : <pre className="term" style={{ margin: 12, maxHeight: 300 }}>{exhibit.content}</pre>}
          </div>
        ) : null}
      </div>
    </section>
  );
}
