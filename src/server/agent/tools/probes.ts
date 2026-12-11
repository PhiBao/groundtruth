import { z } from "zod";
import { randomUUID } from "node:crypto";
import type { AgentTool, ToolContext, ToolResult } from "./index.js";

const MAX_CONCURRENT = 2;

export function createProbeTools(): AgentTool[] {
  let active = 0;
  return [
    {
      schema: {
        name: "spawn_probe",
        description:
          "Run a short throwaway script in an ephemeral sandbox (Sandcovery) for a hypothesis check: parse logs, query data, try an endpoint, run untrusted snippet code. It never touches the reproduction workspace and the sandbox is destroyed afterwards. The sandbox has python3, jq and curl (no node). In your code, {{SERVICE_URL}} is replaced with the reproduction service's public URL. Two at once at most.",
        parameters: {
          type: "object",
          properties: {
            language: { type: "string", enum: ["sh", "node", "python"], description: "Script language" },
            code: { type: "string", description: "The script to run" },
          },
          required: ["code"],
        },
      },
      async execute(ctx: ToolContext, raw): Promise<ToolResult> {
        if (!ctx.probeProvider) return { content: "Sandcovery is not available in this run.", isError: true };
        if (active >= MAX_CONCURRENT) return { content: `Already ${active} probes running. Wait for them to finish.`, isError: true };
        const a = z.object({ language: z.enum(["sh", "node", "python"]).default("sh"), code: z.string().min(1).max(20000) }).parse(raw);
        const code = ctx.boxPublicUrl ? a.code.split("{{SERVICE_URL}}").join(ctx.boxPublicUrl) : a.code;
        active++;
        const probeId = `pr_${randomUUID().slice(0, 8)}`;
        let sandbox: Awaited<ReturnType<NonNullable<ToolContext["probeProvider"]>["createSandbox"]>> | null = null;
        try {
          sandbox = await ctx.probeProvider.createSandbox({ ttlSeconds: 180 });
          ctx.probes.create({ id: probeId, runId: ctx.runId, sandboxId: sandbox.id, provider: sandbox.provider, command: `${a.language}: ${code.slice(0, 140)}` });
          ctx.events.append(ctx.runId, "probe_started", { probeId, sandboxId: sandbox.id, provider: sandbox.provider, language: a.language });

          const file = a.language === "python" ? "/tmp/probe.py" : a.language === "node" ? "/tmp/probe.mjs" : "/tmp/probe.sh";
          const b64 = Buffer.from(code, "utf8").toString("base64");
          await sandbox.exec(`printf %s '${b64}' | base64 -d > ${file}`);
          const cmd = a.language === "python" ? `python3 ${file}` : a.language === "node" ? `node ${file}` : `sh ${file}`;
          const r = await sandbox.exec(cmd, 90_000);
          const output = `${r.stdout}\n${r.stderr}`.trim();
          const status = r.exitCode === 0 ? "succeeded" : "failed";
          ctx.probes.finish(probeId, { exitCode: r.exitCode, output, status });
          const event = ctx.events.append(ctx.runId, "probe_finished", {
            probeId,
            sandboxId: sandbox.id,
            provider: sandbox.provider,
            exitCode: r.exitCode,
            status,
          });
          return { content: `probe ${sandbox.id} (${sandbox.provider}) exit ${r.exitCode}\n${output.slice(-3000)}\n[E${event.id} probe_finished]` };
        } catch (e) {
          ctx.probes.finish(probeId, { exitCode: null, output: (e as Error).message, status: "failed" });
          return { content: `probe failed: ${(e as Error).message}`, isError: true };
        } finally {
          if (sandbox) await sandbox.destroy().catch(() => undefined);
          active--;
        }
      },
    },
  ];
}
