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

const inv = (o) => ({ currency: "PKR", date: "2026-03-05", dueDate: "2026-03-20", number: "INV-2026-001", clientName: "A", items: [{ qty: 1, price: 1000 }], ...o });

test("paisa are shown when there are some", () => {
  assert.strictEqual(I.format(1500, "PKR"), "Rs 1,500");
  assert.strictEqual(I.format(99.5, "PKR"), "Rs 99.50");
  assert.strictEqual(I.format(0.1 + 0.2, "USD"), "$ 0.30");
  assert.strictEqual(I.amountInWords(125000.5), "Rupees One lakh twenty five thousand and fifty paisa only");
  assert.strictEqual(I.amountInWords(7), "Rupees Seven only");
});

test("empty and wrong fields count as zero", () => {
  const t = I.totals({ currency: "PKR", items: [{ qty: "x", price: 5 }, { qty: 1, price: 10 }], discountType: "fixed", discount: -5, taxRate: "abc" });
  assert.deepStrictEqual([t.subtotal, t.discount, t.tax, t.total], [10, 0, 0, 10]);
});

test("the next number after 999, and only of this year and prefix", () => {
  const all = ["INV-2026-999", "INV-2026-1000", "INV-2025-5000", "X-2026-7000", "INV-2026-12b"];
  assert.strictEqual(I.lastNumber(all, "INV", 2026), "INV-2026-1000");
  assert.strictEqual(I.nextNumber(I.lastNumber(all, "INV", 2026), "INV", 2026), "INV-2026-1001");
  assert.strictEqual(I.nextNumber(I.lastNumber(all, "INV", 2027), "INV", 2027), "INV-2027-001");
  assert.strictEqual(I.nextNumber("A-17", "INV", 2026), "A-18");
});

test("report per currency and month", () => {
  const r = I.report([inv(), inv({ status: "paid", date: "2026-04-01", taxRate: 10 }), inv({ amountPaid: 400, dueDate: "2099-01-01" }), inv({ currency: "USD" }), inv({ date: "2025-01-01" }), inv({ items: [] })], 2026, "2026-12-01");
  assert.deepStrictEqual(Object.keys(r), ["PKR", "USD"]);
  const { months, ...sum } = r.PKR;
  assert.deepStrictEqual(sum, { invoiced: 3100, paid: 1500, open: 1600, overdue: 1000, tax: 100, count: 3 });
  assert.deepStrictEqual(months[2], { invoiced: 2000, paid: 400, count: 2 });
});

test("csv", () => {
  const csv = I.toCsv([inv({ clientName: '=x, "y"' })], "2026-12-01").split("\r\n");
  assert.strictEqual(csv[1], 'INV-2026-001,2026-03-05,2026-03-20,"\'=x, ""y""",PKR,1000,0,0,0,1000,0,overdue');
});

test("an imported file can not bring code into the page", () => {
  const d = I.clean({ business: { name: "B", logo: 'x" onerror="alert(1)' }, invoices: [{ currency: "<b>", date: "<i>", items: null, status: "x" }, { id: "i0" }], clients: [null, { name: "C" }] });
  assert.strictEqual(d.business.logo, "");
  assert.deepStrictEqual([d.invoices[0].currency, d.invoices[0].date, d.invoices[0].items.length, d.invoices[0].status], ["PKR", "", 1, "unpaid"]);
  assert.notStrictEqual(d.invoices[0].id, d.invoices[1].id);
  assert.strictEqual(I.clean({ business: { logo: "data:image/png;base64,AAAA" }, invoices: [] }).business.logo, "data:image/png;base64,AAAA");
  assert.throws(() => I.clean({ invoices: [] }));
});
