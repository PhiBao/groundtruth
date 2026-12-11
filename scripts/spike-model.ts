/**
 * T04 spike - proves the TokenFactory model gateway works with tool calling.
 * Usage: pnpm tsx scripts/spike-model.ts [model-id]
 */
import { createModelProvider } from "../src/server/providers/model.js";

process.loadEnvFile(".env");

const modelId = process.argv[2] ?? process.env.MODEL_ID ?? "deepseek-ai/DeepSeek-V4-Pro-0813";
const provider = createModelProvider({
  apiKey: process.env.TOKENFACTORY_API_KEY,
  baseUrl: process.env.TOKENFACTORY_BASE_URL ?? "https://api.tokenfactory.nebius.com/v1",
  modelId,
});

const reply = await provider.chat({
  messages: [
    { role: "system", content: "You are a precise agent. Use the tool when asked for weather." },
    { role: "user", content: "What is the weather in Lisbon? Use the tool." },
  ],
  tools: [
    {
      name: "get_weather",
      description: "Get current weather for a city",
      parameters: {
        type: "object",
        properties: { city: { type: "string", description: "City name" } },
        required: ["city"],
      },
    },
  ],
});

console.log("model:", modelId);
console.log("content:", reply.content);
console.log("toolCalls:", JSON.stringify(reply.toolCalls, null, 2));
console.log("usage:", reply.usage);
if (!reply.toolCalls.length) {
  console.error("NO TOOL CALL - model may not support tool calling");
  process.exit(1);
}
