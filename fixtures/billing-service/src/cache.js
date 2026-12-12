/** Tiny TTL cache used by the invoice read path. */
export class TtlCache {
  constructor(ttlMs = 60_000) {
    this.ttlMs = ttlMs;
    this.entries = new Map();
  }

  get(key) {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (Date.now() - entry.at > this.ttlMs) {
      this.entries.delete(key);
      return undefined;
    }
    return structuredClone(entry.value);
  }

  set(key, value) {
    this.entries.set(key, { value: structuredClone(value), at: Date.now() });
  }

  invalidate(key) {
    this.entries.delete(key);
  }
}
