import type { FastifyInstance } from "fastify";
import type { ArtifactRepo } from "../store/artifacts.js";
import type { RunRepo } from "../store/runs.js";

export function registerArtifactRoutes(app: FastifyInstance, artifacts: ArtifactRepo, runs: RunRepo): void {
  app.get<{ Params: { id: string } }>("/api/runs/:id/artifacts", async (req, reply) => {
    if (!runs.get(req.params.id)) return reply.code(404).send({ error: "run not found" });
    return { artifacts: artifacts.list(req.params.id) };
  });
}
