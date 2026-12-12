import type { FastifyInstance } from "fastify";
import { CreateTicketRequestSchema } from "../../shared/schemas.js";
import type { TicketRepo } from "../store/tickets.js";

/** Simple in-memory throttle for the public write endpoint. */
const recentFiles = new Map<string, number[]>();
export function tooManyReports(ip: string, limit = 10, windowMs = 60_000, now = Date.now()): boolean {
  const recent = (recentFiles.get(ip) ?? []).filter((t) => now - t < windowMs);
  recent.push(now);
  recentFiles.set(ip, recent);
  return recent.length > limit;
}

export function registerTicketRoutes(app: FastifyInstance, tickets: TicketRepo): void {
  app.get("/api/tickets", async () => ({ tickets: tickets.list() }));

  app.get<{ Params: { id: string } }>("/api/tickets/:id", async (req, reply) => {
    const ticket = tickets.get(req.params.id);
    if (!ticket) return reply.code(404).send({ error: "ticket not found" });
    return ticket;
  });

  app.post("/api/tickets", async (req, reply) => {
    if (tooManyReports(req.ip)) return reply.code(429).send({ error: "too many reports, try again in a minute" });
    const parsed = CreateTicketRequestSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid body", issues: parsed.error.issues });
    const ticket = tickets.create(parsed.data);
    return reply.code(201).send(ticket);
  });
}
