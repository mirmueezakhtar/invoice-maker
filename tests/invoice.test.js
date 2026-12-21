const test = require("node:test");
const assert = require("node:assert");
const I = require("../invoice.js");

test("subtotal, percent discount and tax", () => {
  const t = I.totals({ currency: "PKR", items: [{ qty: 2, price: 1500 }, { qty: 1, price: 4000 }], discountType: "percent", discount: 10, taxRate: 18 });
  assert.strictEqual(t.subtotal, 7000);
  assert.strictEqual(t.discount, 700);
  assert.strictEqual(t.tax, 1134);
  assert.strictEqual(t.total, 7434);
});

test("fixed discount cannot go below zero", () => {
  const t = I.totals({ currency: "USD", items: [{ qty: 1, price: 50 }], discountType: "fixed", discount: 80 });
  assert.strictEqual(t.discount, 50);
  assert.strictEqual(t.total, 0);
});

test("no floating point drift", () => {
  const t = I.totals({ currency: "USD", items: [{ qty: 3, price: 0.1 }, { qty: 1, price: 0.2 }] });
  assert.strictEqual(t.subtotal, 0.5);
});

test("tax exempt lines are not taxed", () => {
  const t = I.totals({ currency: "PKR", items: [{ qty: 1, price: 1000 }, { qty: 1, price: 1000, taxExempt: true }], taxRate: 16 });
  assert.strictEqual(t.tax, 160);
  assert.strictEqual(t.total, 2160);
});

test("shipping, payments and balance", () => {
  const t = I.totals({ currency: "USD", items: [{ qty: 4, price: 25 }], shipping: 10, amountPaid: 60 });
  assert.deepStrictEqual([t.total, t.paid, t.balance], [110, 60, 50]);
});

test("next invoice number", () => {
  assert.strictEqual(I.nextNumber("INV-2026-007", "INV", 2026), "INV-2026-008");
  assert.strictEqual(I.nextNumber("INV-2026-099", "INV", 2026), "INV-2026-100");
  assert.strictEqual(I.nextNumber("", "INV", 2027), "INV-2027-001");
  assert.strictEqual(I.nextNumber("INV-2026-045", "INV", 2027), "INV-2027-001");
  assert.strictEqual(I.nextNumber("ACME/19", "ACME", 2026), "ACME/20");
});

test("status", () => {
  const base = { currency: "PKR", items: [{ qty: 1, price: 100 }], dueDate: "2026-12-01" };
  assert.strictEqual(I.status(base, "2026-12-10"), "overdue");
  assert.strictEqual(I.status({ ...base, amountPaid: 40 }, "2026-11-10"), "partial");
  assert.strictEqual(I.status({ ...base, amountPaid: 100 }, "2026-12-10"), "paid");
  assert.strictEqual(I.status({ ...base, status: "paid" }, "2026-12-10"), "paid");
});

test("format uses currency rules", () => {
  assert.strictEqual(I.format(125000, "PKR"), "Rs 125,000");
  assert.strictEqual(I.format(12.5, "USD"), "$ 12.50");
});

test("amount in words with lakh and crore", () => {
  assert.strictEqual(I.inWords(1250), "One thousand two hundred fifty");
  assert.strictEqual(I.inWords(250000), "Two lakh fifty thousand");
  assert.strictEqual(I.inWords(12345678), "One crore twenty three lakh forty five thousand six hundred seventy eight");
  assert.strictEqual(I.inWords(0), "Zero");
});
