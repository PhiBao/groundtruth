import type { Run, Ticket } from "@shared/types";
import { StatusChip } from "./chip";
import { timeAgo } from "../lib/format";

export function TicketRow({ ticket, run, onOpen }: { ticket: Ticket; run?: Run; onOpen: () => void }) {
  return (
    <div
      className="ticket-tab"
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") onOpen();
      }}
      aria-label={`Open ${ticket.id}: ${ticket.title}`}
    >
      <span className={`severity ${ticket.severity}`} aria-hidden="true" />
      <span>
        <span className="id">
          #{ticket.id} · {ticket.service}
        </span>
        <div className="subject">{ticket.title}</div>
        <div className="excerpt">{ticket.body}</div>
      </span>
      <span className="right">
        <StatusChip status={run ? run.status : "open"} />
        <span className="meta">{run ? timeAgo(run.startedAt) : timeAgo(ticket.createdAt)}</span>
      </span>
    </div>
  );
}
