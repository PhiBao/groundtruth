import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";
import { Store } from "../src/store.js";

test("answers the health check", async () => {
  const app = createApp(new Store(":memory:"));
  const res = await app.inject({ method: "GET", url: "/health" });
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().ok, true);
});

test("reads an invoice", async () => {
  const app = createApp(new Store(":memory:"));
  const res = await app.inject({ method: "GET", url: "/invoices/INV-1" });
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().id, "INV-1");
});
