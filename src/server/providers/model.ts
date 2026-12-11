export interface ChatToolCall {
  id: string;
  name: string;
  arguments: string;
}

export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; toolCalls?: ChatToolCall[] }
  | { role: "tool"; content: string; toolCallId: string };

export interface ToolSchema {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ModelReply {
  content: string | null;
  toolCalls: ChatToolCall[];
  finishReason: string | null;
  usage: { promptTokens: number; completionTokens: number } | null;
}

export interface ModelProvider {
  chat(req: {
    messages: ChatMessage[];
    tools?: ToolSchema[];
    temperature?: number;
    maxTokens?: number;
    signal?: AbortSignal;
  }): Promise<ModelReply>;
}

export class ModelError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ModelError";
  }
}

interface OpenAiToolCall {
  id: string;
  function: { name: string; arguments: string };
}

export function createModelProvider(opts: {
  apiKey?: string;
  baseUrl: string;
  modelId: string;
}): ModelProvider {
  return {
    async chat(req) {
      if (!opts.apiKey) throw new ModelError("No model API key configured", 0);
      const body: Record<string, unknown> = {
        model: opts.modelId,
        messages: req.messages.map((m) => {
          if (m.role === "assistant") {
            return {
              role: "assistant",
              content: m.content,
              ...(m.toolCalls?.length
                ? {
                    tool_calls: m.toolCalls.map((t) => ({
                      id: t.id,
                      type: "function",
                      function: { name: t.name, arguments: t.arguments },
                    })),
                  }
                : {}),
            };
          }
          if (m.role === "tool") return { role: "tool", content: m.content, tool_call_id: m.toolCallId };
          return { role: m.role, content: m.content };
        }),
        ...(req.tools?.length
          ? {
              tools: req.tools.map((t) => ({
                type: "function",
                function: { name: t.name, description: t.description, parameters: t.parameters },
              })),
              tool_choice: "auto",
            }
          : {}),
        ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
        ...(req.maxTokens !== undefined ? { max_tokens: req.maxTokens } : {}),
      };
      const res = await fetch(`${opts.baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${opts.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal: req.signal,
      });
      const text = await res.text();
      if (!res.ok) throw new ModelError(`Model request failed (${res.status}): ${text.slice(0, 300)}`, res.status);
      const json = JSON.parse(text) as {
        choices?: Array<{
          message?: { content?: string | null; tool_calls?: OpenAiToolCall[] };
          finish_reason?: string;
        }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const choice = json.choices?.[0];
      const message = choice?.message;
      return {
        content: message?.content ?? null,
        toolCalls: (message?.tool_calls ?? []).map((t) => ({
          id: t.id,
          name: t.function.name,
          arguments: t.function.arguments,
        })),
        finishReason: choice?.finish_reason ?? null,
        usage: json.usage
          ? {
              promptTokens: json.usage.prompt_tokens ?? 0,
              completionTokens: json.usage.completion_tokens ?? 0,
            }
          : null,
      };
    },
  };
}
