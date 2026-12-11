import type { FastifyInstance } from "fastify";
import type { EventLog } from "../events/eventLog.js";
import { formatSse } from "../events/eventLog.js";

export function registerEventRoutes(app: FastifyInstance, log: EventLog): void {
  app.get<{ Params: { id: string }; Querystring: { after?: string; format?: string } }>(
    "/api/runs/:id/events",
    async (req, reply) => {
      const runId = req.params.id;
      const after = Number(req.headers["last-event-id"] ?? req.query.after ?? 0) || 0;

      if (req.query.format === "json") {
        return { events: log.list(runId, after) };
      }

      reply.raw.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      });

      for (const event of log.list(runId, after)) reply.raw.write(formatSse(event));
      const unsubscribe = log.subscribe(runId, (event) => reply.raw.write(formatSse(event)));
      const ping = setInterval(() => reply.raw.write(": ping\n\n"), 15_000);

      req.raw.on("close", () => {
        unsubscribe();
        clearInterval(ping);
      });
      return reply;
    },
  );
}
