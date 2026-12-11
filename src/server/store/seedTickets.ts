import type { NewTicket } from "./tickets.js";

/** The three demo cases, matching the seeded bugs in fixtures/tickets-service. */
export const SEED_TICKETS: Array<NewTicket & { id: string }> = [
  {
    id: "SUP-104",
    title: "Duplicate tickets in the list when paging",
    body:
      "On the tickets list, page 1 shows the same ticket twice (T-102 appears twice). It seems to happen for tickets with several comments. We show 10 per page and some tickets never show up at all.\n\nEndpoint: GET /tickets?page=1&limit=10",
    severity: "high",
    seeded: true,
  },
  {
    id: "SUP-105",
    title: "Comments duplicated when the client retries",
    body:
      'Our mobile client retries POST /tickets/:id/comments on timeout with the same Idempotency-Key, and we end up with two identical comments.\n\nRepro: send { "body": "Looking into it", "idempotency_key": "abc-123" } twice to /tickets/T-101/comments - two comments are created.',
    severity: "medium",
    seeded: true,
  },
  {
    id: "SUP-106",
    title: "Ticket shows overdue on the morning it is due",
    body:
      "A ticket whose due date is today is already flagged overdue at 9am. It should only be overdue after the due date ends.\n\nCheck: GET /tickets/T-100 - due_date is today but overdue is true.",
    severity: "medium",
    seeded: true,
  },
  {
    id: "SUP-107",
    title: "CSV export total does not match its line items",
    body:
      "A customer reports that the CSV export for T-100 does not add up. They sent this script (they run it themselves; we did not run it against production):\n\n```python\nimport csv, sys, urllib.request\nbase = sys.argv[1]\ntext = urllib.request.urlopen(base + '/tickets/T-100/export').read().decode()\nrows = list(csv.DictReader(text.splitlines()))\nitems = sum(float(r['amount']) for r in rows if r['charge_id'] != 'TOTAL')\ntotal = float(next(r['amount'] for r in rows if r['charge_id'] == 'TOTAL'))\nprint(f'line items: {items:.2f}  reported total: {total:.2f}')\nprint('MISMATCH' if abs(items - total) > 0.001 else 'ok')\n```\n\nExpected: the TOTAL equals the sum of the line items. Endpoint: GET /tickets/:id/export (the script takes the service base URL as its first argument).",
    severity: "medium",
    seeded: true,
  },
];
