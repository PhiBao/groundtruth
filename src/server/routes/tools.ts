import type { FastifyInstance } from "fastify";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { DiscoveryProvider } from "../providers/wellknown.js";
import { APP_ROOT, type Config } from "../config.js";

export function agentCard(config: Config, derivedUrl?: string): Record<string, unknown> {
  const url = config.PUBLIC_BASE_URL ?? derivedUrl ?? `http://localhost:${config.PORT}`;
  return {
    name: "Groundtruth",
    description:
      "Reproduction-first debugging agent: takes a failure report, reproduces it in an isolated machine, proves the root cause, fixes it and verifies the same test goes green.",
    url,
    version: "0.1.0",
    protocolVersion: "0.3.0",
    capabilities: { streaming: false },
    defaultInputModes: ["text/plain"],
    defaultOutputModes: ["text/plain"],
    skills: [
      {
        id: "reproduce-failure",
        name: "Reproduce a failure report",
        description: "Runs a report against a repository in an isolated microVM and returns a failing test that proves the symptom.",
        tags: ["debugging", "reproduction", "testing"],
      },
      {
        id: "proof-bundle",
        name: "Produce a proof bundle",
        description: "Returns a cited root cause, the failing test, the patch and the passing test with an attestation hash.",
        tags: ["debugging", "evidence", "mcp"],
      },
    ],
  };
}

export function registerToolRoutes(app: FastifyInstance, discovery: DiscoveryProvider | null, config: Config): void {
  app.get<{ Querystring: { q?: string } }>("/api/tools/resolve", async (req, reply) => {
    if (!discovery) return reply.code(503).send({ error: "discovery unavailable" });
    const q = (req.query.q ?? "").trim() || "web search";
    try {
      const tools = await discovery.search(q, { limit: 8 });
      return { tools };
    } catch (e) {
      return reply.code(502).send({ error: (e as Error).message });
    }
  });

  app.get("/.well-known/agent-card.json", async (req) => {
    const host = req.headers.host;
    const scheme = host && (host.startsWith("localhost") || host.startsWith("127.")) ? "http" : "https";
    const derived = host ? `${scheme}://${host}` : undefined;
    return agentCard(config, derived);
  });

  // Ownership proof for the Wellknown listing. The token line is published by
  // the claim script into data/ (never committed); removing it revokes nothing
  // by itself but breaks re-verification.
  app.get("/.well-known/wellknown-verify.txt", async (_req, reply) => {
    const path = join(APP_ROOT, "data/wellknown-verify.txt");
    if (!existsSync(path)) return reply.code(404).type("text/plain").send("not published\n");
    return reply.type("text/plain").send(readFileSync(path, "utf8"));
  });
}
