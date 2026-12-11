import { test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { openDb } from "../src/db.js";
import { createApp } from "../src/app.js";

test("answers the health check", async () => {
  const app = createApp(openDb(":memory:"));
  const res = await request(app).get("/health");
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
});

test("serves the first page of tickets", async () => {
  const app = createApp(openDb(":memory:"));
  const res = await request(app).get("/tickets?page=1&limit=10");
  assert.equal(res.status, 200);
  assert.ok(res.body.items.length > 0);
});
