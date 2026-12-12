import type { FastifyInstance } from "fastify";
import { CreateRunRequestSchema } from "../../shared/schemas.js";
import { RunBusyError, type RunManager } from "../runs/runManager.js";
import type { RunRepo } from "../store/runs.js";

export function registerRunRoutes(app: FastifyInstance, manager: RunManager, runs: RunRepo): void {
  app.get("/api/runs", async () => ({ runs: runs.list() }));

  app.get<{ Params: { id: string } }>("/api/runs/:id", async (req, reply) => {
    const run = runs.get(req.params.id);
    if (!run) return reply.code(404).send({ error: "run not found" });
    return run;
  });

  app.post("/api/runs", async (req, reply) => {
    const parsed = CreateRunRequestSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid body", issues: parsed.error.issues });
    try {
      const run = await manager.start(parsed.data.ticketId);
      return reply.code(202).send(run);
    } catch (e) {
      if (e instanceof RunBusyError) return reply.code(409).send({ error: e.message });
      return reply.code(400).send({ error: (e as Error).message });
    }
  });

  app.post<{ Params: { id: string } }>("/api/runs/:id/cancel", async (req, reply) => {
    if (!runs.get(req.params.id)) return reply.code(404).send({ error: "run not found" });
    return manager.cancel(req.params.id)
      ? { cancelled: true }
      : reply.code(409).send({ error: "run is not active" });
  });

  app.get<{ Params: { id: string } }>("/api/runs/:id/machine", async (req, reply) => {
    const snapshot = await manager.machine(req.params.id);
    if (!snapshot) return reply.code(404).send({ error: "run not found" });
    return snapshot;
  });
}
