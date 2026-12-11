import { describe, expect, it } from "vitest";
import { createWellknownProvider } from "../../providers/wellknown.js";

// Wellknown is free and needs no key; skip only when explicitly offline.
const offline = process.env.OFFLINE === "1";

describe.skipIf(offline)("Wellknown discovery (live index)", () => {
  const provider = createWellknownProvider({ baseUrl: process.env.WELLKNOWN_BASE_URL ?? "https://wellknown.network" });

  it("resolves live tools for a capability", async () => {
    const tools = await provider.search("web scraping", { limit: 5, liveOnly: true });
    expect(tools.length).toBeGreaterThan(0);
    expect(tools.every((t) => t.status === "live")).toBe(true);
    expect(tools[0]?.handle).toBeTruthy();
  }, 30_000);

  it("reads a record by handle", async () => {
    const tools = await provider.search("web scraping", { limit: 1 });
    const handle = tools[0]?.handle;
    expect(handle).toBeTruthy();
    const record = await provider.get(handle!);
    expect(record.handle).toBe(handle);
  }, 30_000);
});
