import type { ToolRecord } from "../../shared/types.js";

export interface DiscoveryProvider {
  kind: "wellknown";
  search(query: string, opts?: { limit?: number; liveOnly?: boolean }): Promise<ToolRecord[]>;
  get(handle: string): Promise<ToolRecord>;
  submit(cardUrl: string): Promise<Record<string, unknown>>;
  requestClaim(handle: string, method: "dns_txt" | "well_known_file" | "repo_file"): Promise<{ id: string; snippet: string; authorization: string; raw: Record<string, unknown> }>;
  verifyClaim(claimId: string, authorization: string): Promise<Record<string, unknown>>;
}

interface RawRecord {
  id?: string;
  handle?: string;
  name?: string;
  kind?: string;
  status?: string;
  summary?: string;
  shortDescription?: string;
  primaryEndpointUrl?: string | null;
  lastObservedOkAt?: string | null;
}

function mapRecord(r: RawRecord): ToolRecord {
  return {
    handle: String(r.handle ?? r.id ?? ""),
    name: String(r.name ?? r.handle ?? "unknown"),
    kind: String(r.kind ?? "tool"),
    status: String(r.status ?? "unknown"),
    summary: String(r.summary ?? r.shortDescription ?? ""),
    endpoint: r.primaryEndpointUrl ?? null,
    lastObservedOkAt: r.lastObservedOkAt ?? null,
  };
}

export class WellknownError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "WellknownError";
  }
}

export function createWellknownProvider(opts: { baseUrl: string; apiKey?: string }): DiscoveryProvider {
  async function request(path: string, init?: { method?: string; body?: unknown; authorization?: string }): Promise<Record<string, unknown>> {
    const res = await fetch(`${opts.baseUrl.replace(/\/$/, "")}${path}`, {
      method: init?.method ?? "GET",
      headers: {
        ...(init?.body ? { "content-type": "application/json" } : {}),
        ...(init?.authorization
          ? { authorization: init.authorization.startsWith("Bearer ") ? init.authorization : `Bearer ${init.authorization}` }
          : opts.apiKey
            ? { authorization: `Bearer ${opts.apiKey}` }
            : {}),
      },
      body: init?.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(60_000),
    });
    const text = await res.text();
    let json: Record<string, unknown> = {};
    try {
      json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      json = { raw: text.slice(0, 400) };
    }
    if (!res.ok) {
      const err = (json.error ?? {}) as Record<string, unknown>;
      throw new WellknownError(String(err.message ?? `Wellknown ${path} failed (${res.status})`), res.status);
    }
    return json;
  }

  return {
    kind: "wellknown",
    async search(query, o = {}) {
      const params = new URLSearchParams({ q: query, limit: String(o.limit ?? 8) });
      if (o.liveOnly) params.set("status", "live");
      const json = await request(`/api/v1/search?${params.toString()}`);
      const results = Array.isArray(json.results) ? (json.results as RawRecord[]) : [];
      return results.map(mapRecord).filter((r) => (o.liveOnly ? r.status === "live" : true));
    },
    async get(handle) {
      const json = await request(`/api/v1/agents/${encodeURIComponent(handle)}`);
      return mapRecord(json as RawRecord);
    },
    async submit(cardUrl) {
      return request("/api/v1/submit", { method: "POST", body: { cardUrl } });
    },
    async requestClaim(handle, method) {
      const raw = await request("/api/v1/claims", { method: "POST", body: { agent: handle, method } });
      const claim = (raw.claim ?? raw) as Record<string, unknown>;
      const instructions = (claim.instructions ?? {}) as Record<string, unknown>;
      const verify = (claim.verify ?? {}) as Record<string, unknown>;
      return {
        id: String(claim.id ?? ""),
        snippet: String(instructions.snippet ?? ""),
        authorization: String(verify.authorization ?? ""),
        raw,
      };
    },
    async verifyClaim(claimId, authorization) {
      return request(`/api/v1/claims/${encodeURIComponent(claimId)}/verify`, {
        method: "POST",
        body: {},
        authorization,
      });
    },
  };
}
