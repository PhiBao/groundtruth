import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const SEED = {
  invoices: {
    "INV-1": { id: "INV-1", customer: "ada@acme.test", amountCents: 12500, status: "open" },
    "INV-2": { id: "INV-2", customer: "grace@acme.test", amountCents: 4800, status: "paid" },
  },
  payments: [],
};

export class Store {
  constructor(file = process.env.BILLING_DB ?? "./data/billing.json") {
    this.file = file;
    if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
    if (file !== ":memory:" && existsSync(file)) {
      this.data = JSON.parse(readFileSync(file, "utf8"));
    } else {
      this.data = structuredClone(SEED);
      this.persist();
    }
  }

  persist() {
    if (this.file === ":memory:") return;
    writeFileSync(this.file, JSON.stringify(this.data, null, 2));
  }

  getInvoice(id) {
    return this.data.invoices[id] ?? null;
  }

  updateInvoice(id, patch) {
    const invoice = this.data.invoices[id];
    if (!invoice) return null;
    Object.assign(invoice, patch);
    this.persist();
    return invoice;
  }

  /** The write is intentionally asynchronous (disk + downstream ledger). */
  async addPayment(invoiceId, amountCents) {
    await new Promise((resolve) => setTimeout(resolve, 150));
    const payment = { id: `PAY-${this.data.payments.length + 1}`, invoiceId, amountCents, at: new Date().toISOString() };
    this.data.payments.push(payment);
    this.persist();
    return payment;
  }

  listPayments(invoiceId) {
    return this.data.payments.filter((p) => p.invoiceId === invoiceId);
  }
}
