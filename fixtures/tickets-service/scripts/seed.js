import { openDb } from "../src/db.js";

const db = openDb();
console.log("seeded tickets:", db.prepare("SELECT COUNT(*) AS n FROM tickets").get().n);
