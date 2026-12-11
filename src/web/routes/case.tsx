import { useEffect, useState } from "react";
import type { Run } from "@shared/types";
import { api } from "../lib/api";
import { StatusChip } from "../components/chip";

export function Case({ id }: { id: string }) {
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .run(id)
      .then(setRun)
      .catch((e) => setError((e as Error).message));
  }, [id]);

  if (error) return <div className="banner red">{error}</div>;
  if (!run) return <div className="skeleton" style={{ margin: 0 }} />;

  return (
    <>
      <div className="case-head">
        <div>
          <div className="eyebrow">Case {run.id}</div>
          <h1 className="title">Run {run.status}</h1>
        </div>
        <StatusChip status={run.status} />
      </div>
      <div className="banner">The case workspace is being wired up in the next task.</div>
    </>
  );
}
