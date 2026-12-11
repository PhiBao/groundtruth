import type { FastifyInstance } from "fastify";
import { CreateTicketRequestSchema } from "../../shared/schemas.js";
import type { TicketRepo } from "../store/tickets.js";

export function registerTicketRoutes(app: FastifyInstance, tickets: TicketRepo): void {
  app.get("/api/tickets", async () => ({ tickets: tickets.list() }));

  app.get<{ Params: { id: string } }>("/api/tickets/:id", async (req, reply) => {
    const ticket = tickets.get(req.params.id);
    if (!ticket) return reply.code(404).send({ error: "ticket not found" });
    return ticket;
  });

  app.post("/api/tickets", async (req, reply) => {
    const parsed = CreateTicketRequestSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid body", issues: parsed.error.issues });
    const ticket = tickets.create(parsed.data);
    return reply.code(201).send(ticket);
  });
}
