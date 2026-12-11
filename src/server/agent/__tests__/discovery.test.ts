import { afterEach, describe, expect, it } from "vitest";
import { createWellknownProvider, WellknownError } from "../../providers/wellknown.js";

const originalFetch = global.fetch;
afterEach(() => {
  global.fetch = originalFetch;
});

function stubFetch(body: unknown, status = 200) {
  global.fetch = (async () =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })) as typeof fetch;
}

describe("Wellknown provider mapping", () => {
  it("maps records and keeps only live ones when asked", async () => {
    stubFetch({
      results: [
        { handle: "alpha", name: "Alpha", kind: "mcp_server", status: "live", summary: "does A", primaryEndpointUrl: "https://a.example/mcp" },
        { handle: "beta", name: "Beta", kind: "tool", status: "unavailable", summary: "does B" },
      ],
    });
    const provider = createWellknownProvider({ baseUrl: "https://wk.test" });
    const all = await provider.search("anything");
    expect(all).toHaveLength(2);
    const live = await provider.search("anything", { liveOnly: true });
    expect(live).toHaveLength(1);
    expect(live[0]).toMatchObject({ handle: "alpha", status: "live", endpoint: "https://a.example/mcp" });
  });

  it("sends an API key as a bearer token", async () => {
    let seen = "";
    global.fetch = (async (_url: string, init: RequestInit) => {
      seen = String((init.headers as Record<string, string>).authorization ?? "");
      return new Response(JSON.stringify({ results: [] }), { status: 200 });
    }) as typeof fetch;
    await createWellknownProvider({ baseUrl: "https://wk.test", apiKey: "wk_live_x" }).search("q");
    expect(seen).toBe("Bearer wk_live_x");
  });

  it("throws a typed error when the index rejects the request", async () => {
    stubFetch({ error: { message: "rate limited" } }, 429);
    const provider = createWellknownProvider({ baseUrl: "https://wk.test" });
    await expect(provider.search("q")).rejects.toBeInstanceOf(WellknownError);
  });
});

// Live index check - opt in with RUN_E2E=1 (the network is not part of the default suite).
describe.skipIf(process.env.RUN_E2E !== "1")("Wellknown live index", () => {
  it("resolves live tools for a capability", async () => {
    const provider = createWellknownProvider({ baseUrl: process.env.WELLKNOWN_BASE_URL ?? "https://wellknown.network" });
    const tools = await provider.search("web scraping", { limit: 5, liveOnly: true });
    expect(tools.length).toBeGreaterThan(0);
    expect(tools.every((t) => t.status === "live")).toBe(true);
  }, 60_000);
});
