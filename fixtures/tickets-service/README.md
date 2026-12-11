# tickets-service

Acme's support tickets API. Express + SQLite (`node:sqlite`), no build step.

## Run

```bash
npm install
npm run seed      # optional - the DB seeds itself on first open
npm run dev       # http://localhost:4001
npm test          # vitest
```

Environment: `PORT` (default 4001), `DB_PATH` (default `./data/tickets.db`).

## Endpoints

- `GET /health`
- `GET /tickets?page=1&limit=10` - newest first, with the latest comment preview
- `GET /tickets/:id` - includes an `overdue` flag
- `GET /tickets/:id/export` - CSV of charges with a TOTAL line
- `POST /tickets/:id/comments` - `{ body, author?, idempotency_key? }`
