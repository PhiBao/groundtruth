import type { Ticket, Severity } from "../../shared/types.js";
import { nowIso, type Db } from "./db.js";

interface TicketRow {
  id: string;
  title: string;
  body: string;
  service: string;
  severity: Severity;
  created_at: string;
  seeded: number;
}

function toTicket(row: TicketRow): Ticket {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    service: row.service,
    severity: row.severity,
    createdAt: row.created_at,
    seeded: row.seeded === 1,
  };
}

export interface NewTicket {
  title: string;
  body: string;
  service?: string;
  severity?: Severity;
  id?: string;
  seeded?: boolean;
}

export function ticketRepo(db: Db) {
  return {
    list(): Ticket[] {
      const rows = db.prepare("SELECT * FROM tickets ORDER BY created_at DESC").all() as unknown as TicketRow[];
      return rows.map(toTicket);
    },
    get(id: string): Ticket | null {
      const row = db.prepare("SELECT * FROM tickets WHERE id = ?").get(id) as unknown as TicketRow | undefined;
      return row ? toTicket(row) : null;
    },
    create(input: NewTicket): Ticket {
      const id = input.id ?? `SUP-${Math.floor(1000 + Math.random() * 9000)}`;
      const createdAt = nowIso();
      db.prepare(
        "INSERT INTO tickets (id, title, body, service, severity, created_at, seeded) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).run(id, input.title, input.body, input.service ?? "tickets-service", input.severity ?? "medium", createdAt, input.seeded ? 1 : 0);
      return this.get(id) as Ticket;
    },
    count(): number {
      const row = db.prepare("SELECT COUNT(*) AS n FROM tickets").get() as unknown as { n: number };
      return row.n;
    },
  };
}

export type TicketRepo = ReturnType<typeof ticketRepo>;
