import { z } from "zod";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { AgentTool, ToolContext, ToolResult } from "./index.js";
import type { DiscoveryProvider } from "../../providers/wellknown.js";

const CALL_TIMEOUT_MS = 45_000;

export function createDiscoveryTools(discovery: DiscoveryProvider | null): AgentTool[] {
  return [
    {
      schema: {
        name: "find_tool",
        description:
          "Search the Wellknown index of live AI agents, MCP servers and tools for a capability you need (for example 'sqlite query', 'http fetch', 'log search'). Returns records with their observed status and endpoint. Prefer status=live.",
        parameters: {
          type: "object",
          properties: {
            query: { type: "string", description: "Capability you need" },
            limit: { type: "number", description: "Max results (default 5)" },
            liveOnly: { type: "boolean", description: "Only observed-live tools (default true)" },
          },
          required: ["query"],
        },
      },
      async execute(ctx: ToolContext, raw): Promise<ToolResult> {
        if (!discovery) return { content: "Discovery is not available in this run.", isError: true };
        const a = z.object({ query: z.string().min(2), limit: z.number().int().positive().max(10).default(5), liveOnly: z.boolean().default(true) }).parse(raw);
        const tools = await discovery.search(a.query, { limit: a.limit, liveOnly: a.liveOnly });
        const best = tools.find((t) => t.status === "live");
        if (best) {
          ctx.events.append(ctx.runId, "tool_resolved", {
            handle: best.handle,
            name: best.name,
            endpoint: best.endpoint,
            status: best.status,
            query: a.query,
          });
        }
        const lines = tools.map((t) => `- ${t.name} [${t.status}] ${t.handle} ${t.endpoint ?? "(no endpoint)"} - ${t.summary.slice(0, 120)}`);
        return { content: tools.length ? `Resolved tools for "${a.query}":\n${lines.join("\n")}` : `No tools matched "${a.query}".` };
      },
    },
    {
      schema: {
        name: "call_tool",
        description:
          "Connect to a tool resolved by find_tool over MCP and call one of its tools. Use it instead of hardcoding an integration for a capability the stack did not pre-wire.",
        parameters: {
          type: "object",
          properties: {
            handle: { type: "string", description: "Record handle from find_tool" },
            toolName: { type: "string", description: "MCP tool name to call" },
            args: { type: "object", description: "Arguments for the tool" },
          },
          required: ["handle", "toolName"],
        },
      },
      async execute(ctx: ToolContext, raw): Promise<ToolResult> {
        if (!discovery) return { content: "Discovery is not available in this run.", isError: true };
        const a = z.object({ handle: z.string().min(1), toolName: z.string().min(1), args: z.record(z.unknown()).default({}) }).parse(raw);
        const record = await discovery.get(a.handle);
        if (!record.endpoint) return { content: `Tool ${a.handle} has no network endpoint.`, isError: true };
        const client = new Client({ name: "groundtruth", version: "0.1.0" });
        const transport = new StreamableHTTPClientTransport(new URL(record.endpoint));
        try {
          await Promise.race([client.connect(transport), new Promise((_, reject) => setTimeout(() => reject(new Error("connect timeout")), CALL_TIMEOUT_MS))]);
          const list = await client.listTools();
          if (!list.tools.some((t) => t.name === a.toolName)) {
            return { content: `Tool ${a.toolName} not found on ${a.handle}. Available: ${list.tools.map((t) => t.name).join(", ")}`, isError: true };
          }
          const result = await client.callTool({ name: a.toolName, arguments: a.args });
          const content = Array.isArray(result.content)
            ? result.content.map((c) => (c.type === "text" ? c.text : `[${c.type}]`)).join("\n")
            : JSON.stringify(result);
          ctx.events.append(ctx.runId, "tool_resolved", { handle: record.handle, name: record.name, endpoint: record.endpoint, status: record.status, called: a.toolName });
          return { content: content.slice(0, 6000), isError: Boolean(result.isError) };
        } catch (e) {
          return { content: `Calling ${a.toolName} on ${a.handle} failed: ${(e as Error).message}`, isError: true };
        } finally {
          await client.close().catch(() => undefined);
        }
      },
    },
  ];
}
