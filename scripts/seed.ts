import { openDb } from "../src/server/store/db.js";
import { ticketRepo } from "../src/server/store/tickets.js";

try {
  process.loadEnvFile(".env");
} catch {
  // .env is optional outside the demo machine
}

const db = openDb(process.env.DATABASE_PATH ?? "./data/groundtruth.db");
const tickets = ticketRepo(db);

if (tickets.count() === 0) {
  tickets.create({
    id: "SUP-104",
    title: "Duplicate tickets in the list when paging",
    body:
      "On the tickets list, page 1 shows the same ticket twice (T-102 appears twice). It seems to happen for tickets with several comments. We show 10 per page and some tickets never show up at all.\n\nEndpoint: GET /tickets?page=1&limit=10",
    severity: "high",
    seeded: true,
  });
  tickets.create({
    id: "SUP-105",
    title: "Comments duplicated when the client retries",
    body:
      "Our mobile client retries POST /tickets/:id/comments on timeout with the same Idempotency-Key, and we end up with two identical comments.\n\nRepro: send { \"body\": \"Looking into it\", \"idempotency_key\": \"abc-123\" } twice to /tickets/T-101/comments - two comments are created.",
    severity: "medium",
    seeded: true,
  });
  tickets.create({
    id: "SUP-106",
    title: "Ticket shows overdue on the morning it is due",
    body:
      "A ticket whose due date is today is already flagged overdue at 9am. It should only be overdue after the due date ends.\n\nCheck: GET /tickets/T-100 - due_date is today but overdue is true.",
    severity: "medium",
    seeded: true,
  });
}

console.log("tickets in db:", tickets.count());
