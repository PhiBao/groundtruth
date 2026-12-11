import type { FastifyInstance } from "fastify";
import type { ProviderHealth } from "../../shared/types.js";
import type { Config } from "../config.js";

export function providerHealth(c: Config): ProviderHealth[] {
  return [
    {
      name: "model",
      available: Boolean(c.TOKENFACTORY_API_KEY),
      detail: c.TOKENFACTORY_API_KEY ? `${c.MODEL_ID} via TokenFactory` : "TOKENFACTORY_API_KEY is not set",
    },
    {
      name: "box",
      available: Boolean(c.BOXLITE_API_KEY),
      detail: c.BOXLITE_API_KEY ? "BoxLite Cloud configured" : "BOXLITE_API_KEY is not set",
    },
    {
      name: "probe",
      available: Boolean(c.SANDCOVERY_API_KEY),
      detail: c.SANDCOVERY_API_KEY ? "Sandcovery configured" : "SANDCOVERY_API_KEY is not set",
    },
    {
      name: "discovery",
      available: true,
      detail: "Wellknown is free and needs no key",
    },
  ];
}

export function registerHealthRoutes(app: FastifyInstance, config: Config): void {
  app.get("/api/health", async () => ({ ok: true, providers: providerHealth(config) }));
}
