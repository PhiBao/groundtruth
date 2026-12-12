# billing-service

Acme's billing API. Fastify + a JSON file store, no build step.

## Run

```bash
npm install
npm run dev    # http://localhost:4001
npm test       # node --test
```

Environment: `PORT` (default 4001), `BILLING_DB` (default `./data/billing.json`).

## Endpoints

- `GET /health`
- `GET /invoices/:id` - cached for 60s
- `PATCH /invoices/:id` - `{ amountCents?, status?, customer? }`
- `POST /invoices/:id/payments` - `{ amountCents }`
- `GET /invoices/:id/payments`
