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
    return Math.round((Number(amount) || 0) * Math.pow(10, Math.max(d, 2)));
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
      var q = Number(it.qty) || 0, price = toMinor(it.price, cur);
      return { total: Math.round(q * price), exempt: !!it.taxExempt };
    });
    var subtotal = lines.reduce(function (s, l) { return s + l.total; }, 0);
    var taxable = lines.reduce(function (s, l) { return s + (l.exempt ? 0 : l.total); }, 0);

    var discount = 0;
    if (inv.discountType === "percent") discount = Math.round(subtotal * Math.min(100, Math.max(0, Number(inv.discount || 0))) / 100);
    else discount = Math.max(0, Math.min(subtotal, toMinor(inv.discount, cur)));
    // spread the discount over taxable and exempt lines in proportion
    var taxableAfter = subtotal ? taxable - Math.round(discount * taxable / subtotal) : 0;
    var tax = Math.round(taxableAfter * (Number(inv.taxRate) || 0) / 100);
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
    // whole rupees without paisa, but never hide paisa that are there, or the lines do not add up
    var value = Math.round((Number(amount) || 0) * 100) / 100;
    var d = value % 1 ? 2 : c.decimals;
    var n = value.toLocaleString(c.locale, { minimumFractionDigits: d, maximumFractionDigits: d });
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

  // The highest number of this prefix and year. Sorting as text would put 1000 before 999.
  function lastNumber(numbers, prefix, year) {
    var start = (prefix == null ? "INV" : prefix) + "-" + year + "-", best = 0, last = "";
    numbers.forEach(function (n) {
      var m = String(n).indexOf(start) === 0 && /^\d+$/.exec(String(n).slice(start.length));
      if (m && Number(m[0]) > best) { best = Number(m[0]); last = n; }
    });
    return last;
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

  function amountInWords(amount) {
    var whole = Math.floor(Math.abs(amount) + 1e-9), rest = Math.round((Math.abs(amount) - whole) * 100);
    return "Rupees " + inWords(whole) + (rest ? " and " + inWords(rest).toLowerCase() + " paisa" : "") + " only";
  }

  // Invoices of a year per month, one table per currency: {PKR: {months: [{invoiced, paid, count}], ...totals}}
  function report(invoices, year, today) {
    var out = {};
    invoices.forEach(function (inv) {
      if (String(inv.date || "").slice(0, 4) !== String(year)) return;
      var t = totals(inv);
      if (!t.total) return;
      var c = out[inv.currency] = out[inv.currency] || { months: Array.from({ length: 12 }, function () { return { invoiced: 0, paid: 0, count: 0 }; }), invoiced: 0, paid: 0, open: 0, overdue: 0, tax: 0, count: 0 };
      var paid = status(inv, today) === "paid" ? t.total : t.paid, m = c.months[Number(inv.date.slice(5, 7)) - 1];
      var add = function (o, k, v) { o[k] = Math.round((o[k] + v) * 100) / 100; };
      [m, c].forEach(function (o) { add(o, "invoiced", t.total); add(o, "paid", paid); o.count++; });
      add(c, "open", t.total - paid);
      add(c, "tax", t.tax);
      if (status(inv, today) === "overdue") add(c, "overdue", t.total - paid);
    });
    return out;
  }

  function toCsv(invoices, today) {
    var cell = function (v) {
      var s = String(v == null ? "" : v);
      if (typeof v !== "number" && /^[=+@\t-]/.test(s)) s = "'" + s;   // must not run as a formula in Excel
      return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    var rows = [["number", "date", "due", "client", "currency", "subtotal", "discount", "tax", "shipping", "total", "paid", "status"]];
    invoices.forEach(function (i) {
      var t = totals(i), st = status(i, today);
      rows.push([i.number, i.date, i.dueDate, i.clientName, i.currency, t.subtotal, t.discount, t.tax, t.shipping, t.total, st === "paid" ? t.total : t.paid, st]);
    });
    return rows.map(function (x) { return x.map(cell).join(","); }).join("\r\n") + "\r\n";
  }

  // Checks an imported file. The page puts these values into HTML and does math with them.
  function clean(d) {
    if (!d || !Array.isArray(d.invoices) || !d.business) throw new Error("This is not an Invoice Maker export");
    var text = function (v) { return v == null ? "" : String(v); };
    var num = function (v) { return Number(v) || 0; };
    var day = function (v) { return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : ""; };
    var b = {}, ids = {};
    ["name", "address", "phone", "email", "taxId", "prefix", "payment", "logo"].forEach(function (k) { b[k] = text(d.business[k]); });
    if (!/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(b.logo)) b.logo = "";
    return {
      business: b, current: d.current == null ? null : text(d.current),
      clients: (Array.isArray(d.clients) ? d.clients : []).filter(function (c) { return c && c.name; }).map(function (c) { return { name: text(c.name), address: text(c.address), email: text(c.email) }; }),
      invoices: d.invoices.map(function (i, n) {
        if (!i || typeof i !== "object") throw new Error("Invoice " + (n + 1) + " in this file is damaged");
        var id = text(i.id) || "i" + n;
        if (ids[id]) id += "-" + n;
        ids[id] = true;
        var items = (Array.isArray(i.items) ? i.items : []).map(function (it) { return { desc: text(it && it.desc), qty: num(it && it.qty), price: num(it && it.price), taxExempt: !!(it && it.taxExempt) }; });
        return {
          id: id, number: text(i.number), date: day(i.date), dueDate: day(i.dueDate), currency: CURRENCIES[i.currency] ? i.currency : "PKR",
          clientName: text(i.clientName), clientAddress: text(i.clientAddress), clientEmail: text(i.clientEmail),
          items: items.length ? items : [{ desc: "", qty: 1, price: 0 }],
          discount: num(i.discount), discountType: i.discountType === "fixed" ? "fixed" : "percent", taxRate: num(i.taxRate), taxLabel: text(i.taxLabel),
          shipping: num(i.shipping), amountPaid: num(i.amountPaid), status: i.status === "paid" ? "paid" : "unpaid", notes: text(i.notes),
        };
      }),
    };
  }

  return { CURRENCIES: CURRENCIES, totals: totals, format: format, nextNumber: nextNumber, status: status, inWords: inWords,
    lastNumber: lastNumber, amountInWords: amountInWords, report: report, toCsv: toCsv, clean: clean };
});
