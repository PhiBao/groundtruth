import { useEffect, useState } from "react";
import type { ToolRecord } from "@shared/types";

export function ToolsDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<ToolRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/tools/resolve?q=${encodeURIComponent(q || "web search")}`);
        const json = (await res.json()) as { tools?: ToolRecord[]; error?: string };
        if (cancelled) return;
        if (!res.ok) throw new Error(json.error ?? `discovery failed (${res.status})`);
        setItems(json.tools ?? []);
        setError(null);
      } catch (e) {
        if (!cancelled) {
          setError((e as Error).message);
          setItems([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q, open]);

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
      <aside className="drawer" role="dialog" aria-label="Wellknown tools">
        <div className="drawer-head">
          <div>
            <span className="eyebrow">Tools · Wellknown</span>
            <div style={{ fontFamily: "var(--serif)", fontSize: 22 }}>The agent web, live</div>
          </div>
          <button className="btn ghost small" onClick={onClose} aria-label="Close">
            Esc
          </button>
        </div>
        <div className="drawer-body">
          <label className="field" style={{ marginTop: 0 }}>
            <span className="eyebrow">Capability</span>
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. pdf to markdown, browser automation" />
          </label>
          {loading ? <div className="skeleton" /> : null}
          {error ? (
            <div className="banner" style={{ marginTop: 12 }}>
              Discovery unavailable: {error}
            </div>
          ) : null}
          {(items ?? []).map((t) => (
            <div className="tool-row" key={t.handle}>
              <div>
                <div className="t-name">{t.name}</div>
                <div className="t-meta">
                  {t.kind} · {t.handle}
                </div>
              </div>
              <div style={{ textAlign: "right" }}>
                <span className={`dot ${t.status === "live" ? "live" : "warn"}`} />
                <span className="t-meta">{t.status}</span>
              </div>
              <div style={{ gridColumn: "1 / -1" }} className="t-meta">
                {t.summary}
              </div>
            </div>
          ))}
          {items && items.length === 0 && !error ? <p className="meta">No live tools matched. Try a broader capability.</p> : null}
        </div>
      </aside>
    </>
  );
}
