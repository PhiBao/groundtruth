import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

const SCHEMA = `
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS tickets (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  requester TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'normal',
  status TEXT NOT NULL DEFAULT 'open',
  due_date TEXT,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id TEXT NOT NULL REFERENCES tickets(id),
  author TEXT NOT NULL,
  body TEXT NOT NULL,
  idempotency_key TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS charges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id TEXT NOT NULL REFERENCES tickets(id),
  label TEXT NOT NULL,
  amount_cents INTEGER NOT NULL
);
`;

function iso(offsetMinutes = 0) {
  return new Date(Date.now() + offsetMinutes * 60_000).toISOString();
}

function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

export function seed(db) {
  const count = db.prepare("SELECT COUNT(*) AS n FROM tickets").get();
  if (count.n > 0) return;

  const insertTicket = db.prepare(
    "INSERT INTO tickets (id, subject, requester, priority, status, due_date, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );
  const insertComment = db.prepare(
    "INSERT INTO comments (ticket_id, author, body, idempotency_key, created_at) VALUES (?, ?, ?, ?, ?)",
  );

  const subjects = [
    "Cannot export invoice PDF",
    "Login loop on the dashboard",
    "Webhook deliveries delayed",
    "Seat count wrong after downgrade",
    "Attachment upload times out",
    "Password reset email missing",
    "API key rotation fails",
    "Time zone in reports is off",
    "Duplicate charge on renewal",
    "SSO redirect goes to 404",
  ];
  const requesters = ["ada@acme.test", "grace@acme.test", "linus@acme.test", "margaret@acme.test"];

  for (let i = 0; i < 24; i++) {
    const id = `T-${100 + i}`;
    // T-100 is due today; T-101 due tomorrow; the rest spread out.
    const due =
      i === 0 ? todayUtc() : i === 1 ? iso(24 * 60).slice(0, 10) : iso((i - 12) * 24 * 60).slice(0, 10);
    insertTicket.run(
      id,
      subjects[i % subjects.length],
      requesters[i % requesters.length],
      ["low", "normal", "high"][i % 3],
      i % 4 === 0 ? "pending" : "open",
      due,
      iso(-i * 37),
    );
  }

  // T-100 has two comments, T-102 has three, T-105 has two - enough to make
  // joined list queries repeat rows.
  const commentPlan = [
    ["T-100", "ada@acme.test", "Any update on this?", iso(-300)],
    ["T-100", "support@acme.test", "We are on it.", iso(-240)],
    ["T-102", "grace@acme.test", "Retrying the webhook.", iso(-200)],
    ["T-102", "support@acme.test", "Retry scheduled.", iso(-180)],
    ["T-102", "grace@acme.test", "Still delayed.", iso(-120)],
    ["T-105", "linus@acme.test", "Bumping this.", iso(-90)],
    ["T-105", "support@acme.test", "Looking now.", iso(-60)],
  ];
  for (const [ticket, author, body, at] of commentPlan) insertComment.run(ticket, author, body, null, at);

  const insertCharge = db.prepare("INSERT INTO charges (ticket_id, label, amount_cents) VALUES (?, ?, ?)");
  const chargePlan = [
    ["T-100", "Parts", 199],
    ["T-100", "Shipping", 199],
    ["T-100", "Handling", 199],
    ["T-101", "Annual plan", 1250],
    ["T-102", "Seat upgrade", 499],
    ["T-102", "Priority support", 899],
    ["T-105", "Replacement unit", 450],
  ];
  for (const [ticket, label, cents] of chargePlan) insertCharge.run(ticket, label, cents);
}

export function openDb(path = process.env.DB_PATH ?? "./data/tickets.db") {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(SCHEMA);
  seed(db);
  return db;
}
