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

if (tickets.count() === 0) {
  for (const t of SEED_TICKETS) tickets.create(t);
}

console.log("tickets in db:", tickets.count());
