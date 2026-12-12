import { useEffect, useRef, useState } from "react";
import type { MachineSnapshot } from "@shared/types";
import { api } from "../lib/api";

function Block({ label, text, empty }: { label: string; text: string; empty: string }) {
  return (
    <section style={{ marginTop: 16 }}>
      <div className="eyebrow">{label}</div>
      {text.trim() ? (
        <pre className="term" style={{ maxHeight: 240 }}>
          {text}
        </pre>
      ) : (
        <p className="meta">{empty}</p>
      )}
    </section>
  );
}

export function MachineDrawer({ open, onClose, runId }: { open: boolean; onClose: () => void; runId: string }) {
  const [snap, setSnap] = useState<MachineSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const lastFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    lastFocus.current = document.activeElement as HTMLElement;
    closeRef.current?.focus();
    return () => lastFocus.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const load = async () => {
      try {
        const s = await api.machine(runId);
        if (!cancelled) {
          setSnap(s);
          setError(null);
        }
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      }
    };
    void load();
    const timer = setInterval(load, 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [open, runId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    if (open) window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label="Reproduction machine">
        <div className="drawer-head">
          <div>
            <span className="eyebrow">Machine · BoxLite microVM</span>
            <div style={{ fontFamily: "var(--serif)", fontSize: 22 }}>{snap?.boxId ?? "reading…"}</div>
          </div>
          <button ref={closeRef} className="btn ghost small" onClick={onClose} aria-label="Close">
            Esc
          </button>
        </div>
        <div className="drawer-body" aria-live="polite">
          {error ? <div className="banner red">{error}</div> : null}
          {snap ? (
            <>
              <div className="kv">
                <span className="k">State</span>
                <span className="v">
                  <span className={`dot ${snap.running ? "live" : "warn"}`} />
                  {snap.running ? "running - refreshes every 5s" : "stopped after the run"}
                </span>
              </div>
              {snap.serviceUrl ? (
                <div className="kv">
                  <span className="k">Service</span>
                  <span className="v mono">
                    <a href={snap.serviceUrl} target="_blank" rel="noreferrer">
                      {snap.serviceUrl}
                    </a>
                  </span>
                </div>
              ) : null}
              {snap.running ? (
                <>
                  <Block label="Workspace" text={snap.files} empty="No files listed." />
                  <Block label="Service log" text={snap.serviceLog} empty="No service log." />
                  <Block label="Git" text={snap.gitStatus} empty="No git state." />
                </>
              ) : (
                <p className="meta" style={{ marginTop: 12 }}>
                  The machine is stopped after the run. The timeline, exhibits and case file are the record of
                  what happened inside it.
                </p>
              )}
            </>
          ) : (
            <div className="skeleton" />
          )}
        </div>
      </aside>
    </>
  );
}
