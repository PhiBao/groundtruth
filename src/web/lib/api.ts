import type { Artifact, MachineSnapshot, ProofBundle, ProviderHealth, Run, RunEvent, Ticket } from "@shared/types";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const text = await res.text();
  const json = text ? (JSON.parse(text) as unknown) : null;
  if (!res.ok) {
    const message = (json as { error?: string } | null)?.error ?? `${res.status} ${res.statusText}`;
    throw new ApiError(message, res.status);
  }
  return json as T;
}

export const api = {
  tickets: () => request<{ tickets: Ticket[] }>("/api/tickets"),
  ticket: (id: string) => request<Ticket>(`/api/tickets/${id}`),
  createTicket: (input: { title: string; body: string; severity?: string }) =>
    request<Ticket>("/api/tickets", { method: "POST", body: JSON.stringify(input) }),
  runs: () => request<{ runs: Run[] }>("/api/runs"),
  run: (id: string) => request<Run>(`/api/runs/${id}`),
  machine: (id: string) => request<MachineSnapshot>(`/api/runs/${id}/machine`),
  cancelRun: (id: string) => request<{ cancelled: boolean }>(`/api/runs/${id}/cancel`, { method: "POST" }),
  startRun: (ticketId: string) => request<Run>("/api/runs", { method: "POST", body: JSON.stringify({ ticketId }) }),
  events: (id: string) => request<{ events: RunEvent[] }>(`/api/runs/${id}/events?format=json`),
  artifacts: (id: string) => request<{ artifacts: Artifact[] }>(`/api/runs/${id}/artifacts`),
  bundle: (id: string) => request<ProofBundle>(`/api/runs/${id}/bundle`),
  health: () => request<{ ok: boolean; providers: ProviderHealth[] }>("/api/health"),
  config: () => request<{ showcaseRunId: string | null; serviceScope: string }>("/api/config"),
};
