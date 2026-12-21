// Money math and numbering. No DOM, tested with node --test.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Invoice = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var CURRENCIES = {
    PKR: { symbol: "Rs", decimals: 0, locale: "en-PK" },
    USD: { symbol: "$", decimals: 2, locale: "en-US" },
    EUR: { symbol: "€", decimals: 2, locale: "de-DE" },
    GBP: { symbol: "£", decimals: 2, locale: "en-GB" },
    AED: { symbol: "AED", decimals: 2, locale: "en-AE" },
    SAR: { symbol: "SAR", decimals: 2, locale: "en-SA" },
    INR: { symbol: "₹", decimals: 2, locale: "en-IN" },
  };

  // Work in minor units (paisa, cents) so 0.1 + 0.2 problems never reach a total.
  function toMinor(amount, cur) {
    var d = (CURRENCIES[cur] || CURRENCIES.USD).decimals;
    return Math.round(Number(amount || 0) * Math.pow(10, Math.max(d, 2)));
  }
  function fromMinor(minor, cur) {
    var d = (CURRENCIES[cur] || CURRENCIES.USD).decimals;
    return minor / Math.pow(10, Math.max(d, 2));
  }

  /*
   * Order: line totals -> subtotal -> discount -> tax on the discounted amount.
   * Items can be marked taxExempt (e.g. a service outside GST).
   */
  function totals(inv) {
    var cur = inv.currency || "PKR";
    var lines = (inv.items || []).map(function (it) {
      var q = Number(it.qty || 0), price = toMinor(it.price, cur);
      return { total: Math.round(q * price), exempt: !!it.taxExempt };
    });
    var subtotal = lines.reduce(function (s, l) { return s + l.total; }, 0);
    var taxable = lines.reduce(function (s, l) { return s + (l.exempt ? 0 : l.total); }, 0);

    var discount = 0;
    if (inv.discountType === "percent") discount = Math.round(subtotal * Math.min(100, Math.max(0, Number(inv.discount || 0))) / 100);
    else discount = Math.min(subtotal, toMinor(inv.discount, cur));
    // spread the discount over taxable and exempt lines in proportion
    var taxableAfter = subtotal ? taxable - Math.round(discount * taxable / subtotal) : 0;
    var tax = Math.round(taxableAfter * Number(inv.taxRate || 0) / 100);
    var shipping = toMinor(inv.shipping, cur);
    var total = subtotal - discount + tax + shipping;
    var paid = Math.min(total, toMinor(inv.amountPaid, cur));
    var f = function (m) { return fromMinor(m, cur); };
    return {
      lines: lines.map(function (l) { return f(l.total); }),
      subtotal: f(subtotal), discount: f(discount), tax: f(tax), shipping: f(shipping),
      total: f(total), paid: f(paid), balance: f(total - paid),
    };
  }

  function format(amount, cur) {
    var c = CURRENCIES[cur] || CURRENCIES.USD;
    var n = Number(amount || 0).toLocaleString(c.locale, { minimumFractionDigits: c.decimals, maximumFractionDigits: c.decimals });
    return c.symbol + " " + n;
  }

  // INV-2026-007 -> INV-2026-008; keeps zero padding; works with any prefix
  function nextNumber(last, prefix, year) {
    var p = prefix == null ? "INV" : prefix;
    var y = String(year || new Date().getFullYear());
    var m = /^(.*?)(\d+)$/.exec(last || "");
    if (!m || (last.indexOf(y) < 0 && last.indexOf(p + "-") === 0)) return p + "-" + y + "-001";
    var n = String(Number(m[2]) + 1);
    while (n.length < m[2].length) n = "0" + n;
    return m[1] + n;
  }

  function status(inv, today) {
    if (inv.status === "paid") return "paid";
    var t = totals(inv);
    if (t.total > 0 && t.balance <= 0) return "paid";
    if (inv.dueDate && today && inv.dueDate < today) return "overdue";
    if (t.paid > 0) return "partial";
    return "unpaid";
  }

  // amount in words for PKR cheques/receipts, e.g. 1250 -> "One thousand two hundred fifty"
  var ONES = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
    "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
  var TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
  function under1000(n) {
    var out = [];
    if (n >= 100) { out.push(ONES[Math.floor(n / 100)] + " hundred"); n %= 100; }
    if (n >= 20) { out.push(TENS[Math.floor(n / 10)] + (n % 10 ? " " + ONES[n % 10] : "")); }
    else if (n) out.push(ONES[n]);
    return out.join(" ");
  }
  // South Asian grouping: crore, lakh, thousand
  function inWords(amount) {
    var n = Math.floor(Math.abs(Number(amount || 0)));
    if (!n) return "Zero";
    var parts = [];
    var units = [[10000000, "crore"], [100000, "lakh"], [1000, "thousand"]];
    units.forEach(function (u) {
      if (n >= u[0]) { parts.push(inWords(Math.floor(n / u[0])).toLowerCase() + " " + u[1]); n %= u[0]; }
    });
    if (n) parts.push(under1000(n));
    var s = parts.join(" ");
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  return { CURRENCIES: CURRENCIES, totals: totals, format: format, nextNumber: nextNumber, status: status, inWords: inWords };
});
