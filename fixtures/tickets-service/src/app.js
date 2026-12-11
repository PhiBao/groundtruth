import express from "express";
import { randomUUID } from "node:crypto";

export function createApp(db) {
  const app = express();
  app.use(express.json());

  app.get("/health", (_req, res) => {
    res.json({ ok: true, service: "tickets-service" });
  });

  // List tickets with the latest comment preview, newest first.
  app.get("/tickets", (req, res) => {
    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 10) || 10));
    const offset = (page - 1) * limit;
    const rows = db
      .prepare(
        `SELECT t.*, c.body AS last_comment
         FROM tickets t
         LEFT JOIN comments c ON c.ticket_id = t.id
         ORDER BY t.updated_at DESC
         LIMIT ? OFFSET ?`,
      )
      .all(limit, offset);
    res.json({ page, limit, items: rows });
  });

  app.get("/tickets/:id", (req, res) => {
    const ticket = db.prepare("SELECT * FROM tickets WHERE id = ?").get(req.params.id);
    if (!ticket) return res.status(404).json({ error: "not found" });
    const overdue = ticket.due_date ? new Date(ticket.due_date) < new Date() : false;
    res.json({ ...ticket, overdue });
  });

  app.get("/tickets/:id/export", (req, res) => {
    const ticket = db.prepare("SELECT * FROM tickets WHERE id = ?").get(req.params.id);
    if (!ticket) return res.status(404).json({ error: "not found" });
    const charges = db.prepare("SELECT * FROM charges WHERE ticket_id = ? ORDER BY id").all(req.params.id);
    const lines = charges.map((c) => `${c.id},${c.label},${(c.amount_cents / 100).toFixed(2)}`);
    const total = charges.reduce((sum, c) => sum + Math.round(c.amount_cents / 100), 0);
    res.type("text/csv").send(["charge_id,label,amount", ...lines, `TOTAL,,${total.toFixed(2)}`].join("\n"));
  });

  app.post("/tickets/:id/comments", (req, res) => {
    const ticket = db.prepare("SELECT id FROM tickets WHERE id = ?").get(req.params.id);
    if (!ticket) return res.status(404).json({ error: "not found" });
    const body = String(req.body?.body ?? "").trim();
    if (!body) return res.status(400).json({ error: "body required" });
    const key = req.body?.idempotency_key ?? null;
    const result = db
      .prepare(
        "INSERT INTO comments (ticket_id, author, body, idempotency_key, created_at) VALUES (?, ?, ?, ?, ?)",
      )
      .run(req.params.id, String(req.body?.author ?? "customer"), body, key, new Date().toISOString());
    res.status(201).json({ id: Number(result.lastInsertRowid), request_id: randomUUID() });
  });

  return app;
}
