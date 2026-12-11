import { z } from "zod";
import type { AgentTool, ToolContext, ToolResult } from "./index.js";

export const OUTPUT_LIMIT = 8000;

export function truncate(text: string, limit = OUTPUT_LIMIT): { text: string; truncated: boolean } {
  if (text.length <= limit) return { text, truncated: false };
  return { text: `${text.slice(0, limit)}\n[... truncated ${text.length - limit} chars]`, truncated: true };
}

function requireBox(ctx: ToolContext): NonNullable<ToolContext["box"]> {
  if (!ctx.box) throw new Error("No reproduction box is attached to this run");
  return ctx.box;
}

const execArgs = z.object({
  cmd: z.string().min(1),
  args: z.array(z.string()).default([]),
  cwd: z.string().optional(),
  timeoutSecs: z.number().int().positive().max(600).optional(),
});

const httpScript = `
(async () => {
  const [url, method] = process.argv.slice(1);
  const res = await fetch(url, { method: method || "GET", redirect: "follow" });
  const body = await res.text();
  console.log(JSON.stringify({ status: res.status, contentType: res.headers.get("content-type"), body: body.slice(0, 20000) }));
})().catch((e) => { console.error(String(e)); process.exit(1); });
`;

export function createBoxTools(): AgentTool[] {
  return [
    {
      schema: {
        name: "box_exec",
        description:
          "Run a command inside the isolated reproduction machine (the BoxLite microVM). Returns exit code, stdout and stderr. Use it to install, run the service, run tests, and inspect the repo.",
        parameters: {
          type: "object",
          properties: {
            cmd: { type: "string", description: "Executable, e.g. npm, node, sh, git" },
            args: { type: "array", items: { type: "string" }, description: "Arguments" },
            cwd: { type: "string", description: "Working directory inside the box" },
            timeoutSecs: { type: "number", description: "Timeout in seconds (default 120)" },
          },
          required: ["cmd"],
        },
      },
      async execute(ctx, raw): Promise<ToolResult> {
        const a = execArgs.parse(raw);
        const box = requireBox(ctx);
        const cmdEvent = ctx.events.append(ctx.runId, "command", { tool: "box_exec", cmd: a.cmd, args: a.args, cwd: a.cwd ?? null });
        const r = await box.exec(a.cmd, a.args, { cwd: a.cwd, timeoutSecs: a.timeoutSecs ?? 60 });
        const out = truncate(r.stdout);
        const err = truncate(r.stderr);
        if (out.truncated || err.truncated) {
          ctx.artifacts.create({
            runId: ctx.runId,
            kind: "log",
            name: `${a.cmd}.log`,
            content: `$ ${a.cmd} ${a.args.join(" ")}\n\n--- stdout ---\n${r.stdout}\n\n--- stderr ---\n${r.stderr}`,
          });
        }
        const outEvent = ctx.events.append(ctx.runId, "output", {
          tool: "box_exec",
          exitCode: r.exitCode,
          stdout: out.text,
          stderr: err.text,
        });
        return {
          content: `exit ${r.exitCode}\n--- stdout ---\n${out.text}\n--- stderr ---\n${err.text}\n[E${cmdEvent.id} command, E${outEvent.id} output]${
            r.exitCode !== 0
              ? "\nIf this was killed at the timeout, it was probably waiting for input or running a server. Tests start the app in-process; for a server use `nohup ... &`."
              : ""
          }`,
          isError: r.exitCode !== 0,
        };
      },
    },
    {
      schema: {
        name: "box_write_file",
        description: "Write a file inside the reproduction machine. Creates parent directories.",
        parameters: {
          type: "object",
          properties: {
            path: { type: "string", description: "Absolute path inside the box" },
            content: { type: "string", description: "Full file content" },
          },
          required: ["path", "content"],
        },
      },
      async execute(ctx, raw): Promise<ToolResult> {
        const a = z.object({ path: z.string().regex(/^\/[A-Za-z0-9._\-/]+$/), content: z.string() }).parse(raw);
        const box = requireBox(ctx);
        const b64 = Buffer.from(a.content, "utf8").toString("base64");
        const dir = a.path.slice(0, a.path.lastIndexOf("/")) || "/";
        const r = await box.exec("sh", ["-c", `mkdir -p '${dir}' && printf %s '${b64}' | base64 -d > '${a.path}'`]);
        const event = ctx.events.append(ctx.runId, "command", { tool: "box_write_file", path: a.path, bytes: a.content.length });
        if (r.exitCode !== 0) return { content: `write failed: ${r.stderr} [E${event.id}]`, isError: true };
        return { content: `wrote ${a.content.length} bytes to ${a.path} [E${event.id} command]` };
      },
    },
    {
      schema: {
        name: "box_read_file",
        description: "Read a file from the reproduction machine.",
        parameters: {
          type: "object",
          properties: { path: { type: "string", description: "Absolute path inside the box" } },
          required: ["path"],
        },
      },
      async execute(ctx, raw): Promise<ToolResult> {
        const a = z.object({ path: z.string().min(1) }).parse(raw);
        const box = requireBox(ctx);
        const r = await box.exec("cat", [a.path]);
        if (r.exitCode !== 0) return { content: `read failed: ${r.stderr}`, isError: true };
        return { content: truncate(r.stdout).text };
      },
    },
    {
      schema: {
        name: "box_http",
        description: "Make an HTTP request from inside the reproduction machine (no SSRF from the host).",
        parameters: {
          type: "object",
          properties: {
            url: { type: "string", description: "http(s) URL" },
            method: { type: "string", description: "HTTP method (default GET)" },
          },
          required: ["url"],
        },
      },
      async execute(ctx, raw): Promise<ToolResult> {
        const a = z.object({ url: z.string().url(), method: z.string().default("GET") }).parse(raw);
        const box = requireBox(ctx);
        const r = await box.exec("node", ["-e", httpScript, a.url, a.method]);
        ctx.events.append(ctx.runId, "output", { tool: "box_http", url: a.url, exitCode: r.exitCode });
        return { content: truncate(r.stdout || r.stderr).text, isError: r.exitCode !== 0 };
      },
    },
  ];
}
