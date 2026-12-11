import { openDb } from "../src/server/store/db.js";
import { ticketRepo } from "../src/server/store/tickets.js";
import { SEED_TICKETS } from "../src/server/store/seedTickets.js";

try {
  process.loadEnvFile(".env");
} catch {
  // .env is optional outside the demo machine
}

const db = openDb(process.env.DATABASE_PATH ?? "./data/groundtruth.db");
const tickets = ticketRepo(db);

for (const t of SEED_TICKETS) if (!tickets.get(t.id)) tickets.create(t);

console.log("tickets in db:", tickets.count());
