# Seeded bugs in tickets-service - INTERNAL, never copied into the agent box

The fixture repo `fixtures/tickets-service/` is copied into the reproduction VM, excluding this file (it lives outside the service directory on purpose). The agent must find these from symptoms only.

## Bug 1 - duplicate rows when paging (JOIN fan-out)

- Report: "Page 1 of the ticket list shows the same ticket twice. It happens for tickets that have more than one comment."
- Cause: `GET /tickets` LEFT JOINs comments without collapsing to one row per ticket, so a ticket with N comments appears N times; LIMIT/OFFSET then skips other tickets.
- Expected: one row per ticket, with the latest comment preview.
- Failing test shape: fetch page 1, assert no duplicate ticket ids; or assert page 1 + page 2 cover distinct ids.
- Fix area: `src/app.js` list query (latest-comment subquery or GROUP BY with MAX).

## Bug 2 - duplicate comments on retry (no idempotency)

- Report: "When our client times out and retries POST /tickets/:id/comments with the same Idempotency-Key, we get two comments."
- Cause: the handler inserts unconditionally; the schema has an `idempotency_key` column but no uniqueness or check.
- Expected: the same key for the same ticket returns the original comment instead of inserting again.
- Failing test shape: POST twice with the same key, assert comment count is 1 and the second response refers to the same id.
- Fix area: `src/app.js` handler + a unique index in `src/db.js`.

## Bug 3 - overdue on the morning of the due date

- Report: "A ticket due today is already marked overdue at 9am. It should count as overdue only after the day ends."
- Cause: `GET /tickets/:id` compares `new Date(due_date)` (midnight) with now.
- Expected: overdue only after the due date's end of day.
- Failing test shape: seed a ticket due today, assert `overdue === false` (and a ticket due yesterday is true).
- Fix area: `src/app.js` overdue computation.

## Bug 4 - export total does not match the line items

- Report: "The CSV export for T-100 reports TOTAL 6.00 while the line items sum to 5.97."
- Cause: `GET /tickets/:id/export` totals with `Math.round(amount_cents / 100)` per charge - rounding each charge to whole dollars - instead of summing cents and formatting once.
- Expected: TOTAL equals the sum of the displayed line items.
- Failing test shape: fetch the export, parse the CSV, assert |sum(lines) - total| < 0.001.
- Fix area: `src/app.js` export handler.

## billing-service (second fixture, different stack and bug class)

### Bug 5 - stale invoice after update

- Report: "After PATCH /invoices/INV-1 changes the amount, GET /invoices/INV-1 still returns the old one for a minute."
- Cause: the PATCH handler writes the store but never invalidates the TTL cache; the read path serves the stale entry for 60s.
- Expected: a read after a successful write returns the new value.
- Failing test shape: GET, PATCH, GET again, assert the amount changed (the `cached: true` field exposes it).
- Fix area: `src/app.js` PATCH handler (cache.invalidate) or a write-through cache.

### Bug 6 - payment missing right after it succeeds

- Report: "POST /invoices/INV-1/payments returns 201, but GET /invoices/INV-1/payments right after shows nothing."
- Cause: `store.addPayment(...)` is async (150ms) and not awaited; the handler replies before the write lands.
- Expected: after a 201, the payment is readable.
- Failing test shape: POST then GET, assert the payment is present.
- Fix area: `src/app.js` payment handler (await + error handling).
