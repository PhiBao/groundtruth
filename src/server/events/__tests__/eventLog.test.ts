import { describe, expect, it } from "vitest";
import { openDb } from "../../store/db.js";
import { eventRepo, runRepo } from "../../store/runs.js";
import { ticketRepo as ticketsRepo } from "../../store/tickets.js";
import { createEventLog, formatSse } from "../eventLog.js";

function setup() {
  const db = openDb(":memory:");
  const tickets = ticketsRepo(db);
  tickets.create({ id: "SUP-1", title: "Bug", body: "breaks" });
  runRepo(db).create({ id: "run_1", ticketId: "SUP-1", model: "m" });
  return createEventLog(eventRepo(db));
}

describe("event log", () => {
  it("delivers events in order to subscribers", () => {
    const log = setup();
    const received: number[] = [];
    log.subscribe("run_1", (e) => received.push(e.seq));
    log.append("run_1", "command", { n: 1 });
    log.append("run_1", "output", { n: 2 });
    log.append("run_1", "finding", { n: 3 });
    expect(received).toEqual([1, 2, 3]);
  });

  it("replays only events after a reconnection point", () => {
    const log = setup();
    log.append("run_1", "command", { n: 1 });
    log.append("run_1", "command", { n: 2 });
    log.append("run_1", "command", { n: 3 });
    const missing = log.list("run_1", 1).map((e) => e.seq);
    expect(missing).toEqual([2, 3]);
  });

  it("stops delivering after unsubscribe", () => {
    const log = setup();
    let count = 0;
    const unsubscribe = log.subscribe("run_1", () => count++);
    log.append("run_1", "command", {});
    unsubscribe();
    log.append("run_1", "command", {});
    expect(count).toBe(1);
  });

  it("formats an SSE frame with the seq as id", () => {
    const log = setup();
    const e = log.append("run_1", "finding", { claim: "x" });
    const frame = formatSse(e);
    expect(frame).toContain(`id: ${e.seq}`);
    expect(frame).toContain("event: finding");
    expect(frame.endsWith("\n\n")).toBe(true);
  });
});
