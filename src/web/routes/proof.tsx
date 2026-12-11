import { useEffect, useState } from "react";
import type { ProofBundle } from "@shared/types";
import { api } from "../lib/api";

export function Proof({ id }: { id: string }) {
  const [bundle, setBundle] = useState<ProofBundle | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .bundle(id)
      .then(setBundle)
      .catch((e) => setError((e as Error).message));
  }, [id]);

  if (error) return <div className="banner">Proof bundle not ready: {error}</div>;
  if (!bundle) return <div className="skeleton" style={{ margin: 0 }} />;
  return (
    <>
      <div className="eyebrow">Proof · {bundle.ticketId}</div>
      <h1 className="title">{bundle.title}</h1>
      <p className="summary-text">{bundle.rootCause}</p>
      <div className="section-label">Raw bundle</div>
      <pre className="term">{JSON.stringify(bundle, null, 2)}</pre>
    </>
  );
}
