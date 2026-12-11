import { useCallback, useEffect, useState } from "react";
import type { Run, Ticket } from "@shared/types";
import { api } from "../lib/api";
import { navigate } from "../lib/router";
import { TicketRow } from "../components/ticketRow";

const EXAMPLES = [
  {
    label: "duplicate rows when paging",
    title: "Tickets repeat across pages",
    body: "When I page through /tickets with limit=10, the same ticket appears twice on page 1, and some tickets never appear at all.\n\nEndpoint: GET /tickets?page=1&limit=10",
  },
  {
    label: "comment saved twice",
    title: "A retried comment is stored twice",
    body: "Our client retried POST /tickets/:id/comments with the same Idempotency-Key after a timeout and we got two identical comments.",
  },
  {
    label: "overdue a day early",
    title: "Overdue flag is a day early",
    body: "A ticket due today is flagged overdue in the morning. GET /tickets/T-100 shows overdue=true before the due date has ended.",
  },
];

export function Inbox() {
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [showcaseRunId, setShowcaseRunId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");

  const load = useCallback(async () => {
    try {
      const [t, r, c] = await Promise.all([api.tickets(), api.runs(), api.config()]);
      setTickets(t.tickets);
      setRuns(r.runs);
      setShowcaseRunId(c.showcaseRunId);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
      setTickets([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const latestRunFor = (ticketId: string): Run | undefined =>
    runs
      .filter((r) => r.ticketId === ticketId)
      .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))[0];

  const showcaseRun = showcaseRunId ? runs.find((r) => r.id === showcaseRunId) : undefined;
  const showcaseTicket = showcaseRun ? tickets?.find((t) => t.id === showcaseRun.ticketId) : undefined;

  const openCase = async (ticket: Ticket) => {
    const latest = latestRunFor(ticket.id);
    if (latest) {
      navigate(`/cases/${latest.id}`);
      return;
    }
    setBusy(ticket.id);
    setError(null);
    try {
      const run = await api.startRun(ticket.id);
      navigate(`/cases/${run.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };

  const fileReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || body.trim().length < 10) {
      setError("A title and at least 10 characters of report are required.");
      return;
    }
    try {
      await api.createTicket({ title: title.trim(), body: body.trim() });
      setTitle("");
      setBody("");
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <>
      <div className="page-head">
        <div className="eyebrow">Cases · open</div>
        <h1 className="title">
          Failure reports, <em>on the record.</em>
        </h1>
        <p className="lead">
          Paste a report. Get back a failing test, a root cause, and a verified fix - executed in an isolated
          machine, not guessed from a stack trace.
        </p>
      </div>

      {error ? (
        <div className="banner red" role="alert">
          <span>{error}</span>
          <button className="btn ghost small" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      ) : null}

      {showcaseRun ? (
        <section className="showcase" aria-label="Showcase case">
          <div>
            <div className="eyebrow">Start here · a finished case</div>
            <h2 className="showcase-title">{showcaseTicket?.title ?? "A finished case"}</h2>
            <p className="meta" style={{ margin: 0 }}>
              {showcaseRun.id} · {showcaseRun.status} · proof bundle available
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {showcaseRun.status === "succeeded" ? (
              <button className="btn" onClick={() => navigate(`/cases/${showcaseRun.id}/proof`)}>
                Read the proof
              </button>
            ) : null}
            <button className="btn ghost" onClick={() => navigate(`/cases/${showcaseRun.id}`)}>
              Open the case
            </button>
          </div>
        </section>
      ) : null}

      <div className="inbox-grid">
        <section className="case-list" aria-label="Open cases">
          <div className="case-list-head">
            <span className="eyebrow">The docket</span>
            <span className="meta">{tickets ? `${tickets.length} filed` : "loading"}</span>
          </div>
          {tickets === null ? (
            <>
              <div className="skeleton" />
              <div className="skeleton" />
              <div className="skeleton" />
            </>
          ) : tickets.length === 0 ? (
            <div className="empty">
              <div className="big">No open cases.</div>
              <p>File a failure report on the right and the agent will take it from there.</p>
            </div>
          ) : (
            tickets.map((t) => (
              <TicketRow key={t.id} ticket={t} run={latestRunFor(t.id)} onOpen={() => void openCase(t)} />
            ))
          )}
          {busy ? <div className="meta" style={{ padding: "8px 14px" }}>Opening case {busy}…</div> : null}
        </section>

        <form className="paper-form" onSubmit={fileReport} aria-label="File a failure report">
          <div className="eyebrow">New case</div>
          <h2>File a failure report</h2>
          <p className="meta" style={{ marginTop: 0 }}>
            Runs against the bundled tickets-service: pagination, comments, due dates. Anything else fails
            honestly rather than pretending.
          </p>
          <label className="field">
            <span className="eyebrow">Summary</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Duplicate rows when paging tickets"
              maxLength={120}
            />
          </label>
          <label className="field">
            <span className="eyebrow">Report</span>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={"What happened, what you expected, and how to see it.\n\nEndpoint, request, error, anything you have."}
              maxLength={8000}
            />
          </label>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
            {EXAMPLES.map((ex) => (
              <button
                key={ex.label}
                type="button"
                className="chip"
                style={{ cursor: "pointer", background: "transparent" }}
                onClick={() => {
                  setTitle(ex.title);
                  setBody(ex.body);
                }}
              >
                {ex.label}
              </button>
            ))}
          </div>
          <div className="form-foot">
            <span className="meta">service · tickets-service</span>
            <button className="btn" type="submit">
              File report
            </button>
          </div>
        </form>
      </div>
    </>
  );
}
