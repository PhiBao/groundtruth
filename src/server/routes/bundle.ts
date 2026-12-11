import type { FastifyInstance } from "fastify";
import { BundleIncompleteError, assembleBundle } from "../agent/bundle.js";
import type { RunRepo, ProbeRepo } from "../store/runs.js";
import type { ArtifactRepo } from "../store/artifacts.js";
import type { TicketRepo } from "../store/tickets.js";
import type { EventLog } from "../events/eventLog.js";

export function registerBundleRoutes(
  app: FastifyInstance,
  deps: { runs: RunRepo; tickets: TicketRepo; artifacts: ArtifactRepo; probes: ProbeRepo; events: EventLog },
): void {
  app.get<{ Params: { id: string } }>("/api/runs/:id/bundle", async (req, reply) => {
    const run = deps.runs.get(req.params.id);
    if (!run) return reply.code(404).send({ error: "run not found" });
    const ticket = deps.tickets.get(run.ticketId);
    if (!ticket) return reply.code(404).send({ error: "ticket not found" });
    try {
      return assembleBundle({ run, ticket, artifacts: deps.artifacts, probes: deps.probes, events: deps.events });
    } catch (e) {
      if (e instanceof BundleIncompleteError) return reply.code(409).send({ error: e.message, missing: e.missing });
      throw e;
    }
  });
}
