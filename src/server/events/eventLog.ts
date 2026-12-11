import type { EventType, RunEvent } from "../../shared/types.js";
import type { EventRepo } from "../store/runs.js";

export interface EventLog {
  append(runId: string, type: EventType, payload: Record<string, unknown>): RunEvent;
  list(runId: string, afterSeq?: number): RunEvent[];
  subscribe(runId: string, listener: (event: RunEvent) => void): () => void;
  closeRun(runId: string): void;
}

export function createEventLog(repo: EventRepo): EventLog {
  const listeners = new Map<string, Set<(event: RunEvent) => void>>();
  return {
    append(runId, type, payload) {
      const event = repo.append(runId, type, payload);
      const subs = listeners.get(runId);
      if (subs) for (const listener of subs) listener(event);
      return event;
    },
    list(runId, afterSeq = 0) {
      return repo.list(runId, afterSeq);
    },
    subscribe(runId, listener) {
      let subs = listeners.get(runId);
      if (!subs) {
        subs = new Set();
        listeners.set(runId, subs);
      }
      subs.add(listener);
      return () => {
        subs.delete(listener);
        if (subs.size === 0) listeners.delete(runId);
      };
    },
    closeRun(runId) {
      listeners.delete(runId);
    },
  };
}

/** Serialize one event as an SSE frame. `seq` is the SSE id so clients can reconnect with Last-Event-ID. */
export function formatSse(event: RunEvent): string {
  return `id: ${event.seq}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
}
