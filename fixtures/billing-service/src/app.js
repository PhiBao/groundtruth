import Fastify from "fastify";
import { Store } from "./store.js";
import { TtlCache } from "./cache.js";

export function createApp(store = new Store(), cache = new TtlCache()) {
  const app = Fastify({ logger: false });

  app.get("/health", async () => ({ ok: true, service: "billing-service" }));

  app.get("/invoices/:id", async (req, reply) => {
    const cached = cache.get(req.params.id);
    if (cached) return { ...cached, cached: true };
    const invoice = store.getInvoice(req.params.id);
    if (!invoice) return reply.code(404).send({ error: "not found" });
    cache.set(req.params.id, invoice);
    return { ...invoice, cached: false };
  });

  app.patch("/invoices/:id", async (req, reply) => {
    const invoice = store.updateInvoice(req.params.id, req.body ?? {});
    if (!invoice) return reply.code(404).send({ error: "not found" });
    return invoice;
  });

  app.post("/invoices/:id/payments", async (req, reply) => {
    const invoice = store.getInvoice(req.params.id);
    if (!invoice) return reply.code(404).send({ error: "not found" });
    const amountCents = Number(req.body?.amountCents ?? 0);
    if (amountCents <= 0) return reply.code(400).send({ error: "amountCents required" });
    store.addPayment(req.params.id, amountCents);
    return reply.code(201).send({ accepted: true });
  });

  app.get("/invoices/:id/payments", async (req) => ({ payments: store.listPayments(req.params.id) }));

  return app;
}
