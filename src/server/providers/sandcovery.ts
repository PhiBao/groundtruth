import { randomUUID } from "node:crypto";

export interface ProbeExecResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export interface ProbeSandbox {
  id: string;
  provider: string | null;
  exec(command: string, timeoutMs?: number): Promise<ProbeExecResult>;
  destroy(): Promise<void>;
}

export interface ProbeProvider {
  kind: "sandcovery";
  createSandbox(opts?: { ttlSeconds?: number; slug?: string }): Promise<ProbeSandbox>;
}

const DEFAULT_TIMEOUT_MS = 60_000;

export class SandcoveryError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = "SandcoveryError";
  }
}

async function request(
  baseUrl: string,
  apiKey: string | undefined,
  path: string,
  init: { method: string; body?: unknown; idempotencyKey?: string; timeoutMs?: number },
): Promise<Record<string, unknown>> {
  const res = await fetch(`${baseUrl.replace(/\/$/, "")}/api/v1${path}`, {
    method: init.method,
    headers: {
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.idempotencyKey ? { "Idempotency-Key": init.idempotencyKey } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(init.timeoutMs ?? DEFAULT_TIMEOUT_MS),
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  if (!res.ok) {
    const err = (json.error ?? {}) as Record<string, unknown>;
    const code = String(err.code ?? json.reason ?? res.status);
    const message = String(err.message ?? json.message ?? text.slice(0, 300));
    throw new SandcoveryError(`Sandcovery ${init.method} ${path} failed: ${message}`, res.status, code);
  }
  return json;
}

export function createSandcoveryProvider(opts: { apiKey?: string; baseUrl: string }): ProbeProvider {
  return {
    kind: "sandcovery",
    async createSandbox(o = {}) {
      const created = await request(opts.baseUrl, opts.apiKey, "/sandboxes", {
        method: "POST",
        idempotencyKey: randomUUID(),
        body: { slug: o.slug ?? "sandcovery/2x4:cheapest", ttl_seconds: o.ttlSeconds ?? 300 },
      });
      const id = String(created.id ?? created.sandbox_id ?? "");
      if (!id) throw new SandcoveryError("Sandcovery create returned no sandbox id", 500, "bad_response");
      const provider = created.provider != null ? String(created.provider) : null;
      return {
        id,
        provider,
        async exec(command, timeoutMs) {
          const r = await request(opts.baseUrl, opts.apiKey, `/sandboxes/${id}/exec`, {
            method: "POST",
            body: { command },
            timeoutMs,
          });
          return {
            exitCode: Number(r.exit_code ?? 0),
            stdout: String(r.stdout ?? ""),
            stderr: String(r.stderr ?? ""),
          };
        },
        async destroy() {
          await request(opts.baseUrl, opts.apiKey, `/sandboxes/${id}`, { method: "DELETE" }).catch(
            () => undefined,
          );
        },
      };
    },
  };
}
