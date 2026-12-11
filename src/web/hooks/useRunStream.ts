import { useEffect, useRef, useState } from "react";
import type { RunEvent } from "@shared/types";
import { EVENT_TYPES } from "@shared/types";
import { api } from "../lib/api";

export interface RunStream {
  events: RunEvent[];
  connected: boolean;
  loading: boolean;
  error: string | null;
}

export function useRunStream(runId: string): RunStream {
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const seen = useRef(new Set<number>());

  useEffect(() => {
    seen.current = new Set();
    setEvents([]);
    setLoading(true);
    setError(null);
    let cancelled = false;

    const add = (incoming: RunEvent[]) => {
      const fresh = incoming.filter((e) => !seen.current.has(e.id));
      if (!fresh.length) return;
      fresh.forEach((e) => seen.current.add(e.id));
      setEvents((prev) => [...prev, ...fresh].sort((a, b) => a.seq - b.seq));
    };

    api
      .events(runId)
      .then((r) => {
        if (!cancelled) {
          add(r.events);
          setLoading(false);
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setError((e as Error).message);
          setLoading(false);
        }
      });

    const source = new EventSource(`/api/runs/${runId}/events`);
    source.onopen = () => setConnected(true);
    source.onerror = () => setConnected(false);
    const handlers: Array<[string, (e: MessageEvent) => void]> = EVENT_TYPES.map((type) => [
      type,
      (e: MessageEvent) => {
        try {
          add([JSON.parse(e.data) as RunEvent]);
        } catch {
          // ignore malformed frames
        }
      },
    ]);
    for (const [type, fn] of handlers) source.addEventListener(type, fn as EventListener);

    return () => {
      cancelled = true;
      source.close();
    };
  }, [runId]);

  return { events, connected, loading, error };
}
