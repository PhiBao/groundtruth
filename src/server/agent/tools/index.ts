import type { ToolSchema } from "../../providers/model.js";
import type { BoxHandle } from "../../providers/boxlite.js";
import type { EventLog } from "../../events/eventLog.js";
import type { ArtifactRepo } from "../../store/artifacts.js";
import type { ProbeRepo } from "../../store/runs.js";
import type { ProbeProvider } from "../../providers/sandcovery.js";

export interface ToolContext {
  runId: string;
  box: BoxHandle | null;
  events: EventLog;
  artifacts: ArtifactRepo;
  probes: ProbeRepo;
  probeProvider: ProbeProvider | null;
  boxPublicUrl: string | null;
}

export interface ToolResult {
  content: string;
  isError?: boolean;
}

export interface AgentTool {
  schema: ToolSchema;
  execute(ctx: ToolContext, args: unknown): Promise<ToolResult>;
}

export interface ToolRegistry {
  schemas(): ToolSchema[];
  get(name: string): AgentTool | undefined;
}

export function createToolRegistry(tools: AgentTool[]): ToolRegistry {
  const byName = new Map(tools.map((t) => [t.schema.name, t]));
  return {
    schemas: () => tools.map((t) => t.schema),
    get: (name) => byName.get(name),
  };
}
