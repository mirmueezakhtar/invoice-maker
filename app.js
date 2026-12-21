(function () {
  "use strict";
  var KEY = "invoice-maker:v1";
  var $ = function (id) { return document.getElementById(id); };
  function today() { var d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
  function plusDays(s, n) { var d = new Date(s + "T00:00:00"); d.setDate(d.getDate() + n); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  var db = load();
  function load() {
    try { var d = JSON.parse(localStorage.getItem(KEY)); if (d && Array.isArray(d.invoices)) return d; } catch (e) { /* first run */ }
    return { business: { name: "", address: "", phone: "", email: "", taxId: "", prefix: "INV", payment: "", logo: "" }, clients: [], invoices: [], current: null };
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(db)); }
    catch (e) { alert("Could not save. The logo may be too large for browser storage, try a smaller image."); }
  }

  function blankInvoice() {
    var last = db.invoices.map(function (i) { return i.number; }).sort().pop();
    var prev = db.invoices[db.invoices.length - 1];
    return {
      id: Date.now().toString(36), number: Invoice.nextNumber(last, db.business.prefix || "INV", new Date().getFullYear()),
      date: today(), dueDate: plusDays(today(), 14), currency: prev ? prev.currency : "PKR",
      clientName: "", clientAddress: "", clientEmail: "", items: [{ desc: "", qty: 1, price: 0 }],
      discount: 0, discountType: "percent", taxRate: prev ? prev.taxRate : 0, taxLabel: prev ? prev.taxLabel : "GST",
      shipping: 0, amountPaid: 0, status: "unpaid", notes: prev ? prev.notes : "Thank you for your business.",
    };
  }
  function cur() { return db.invoices.find(function (i) { return i.id === db.current; }); }

  // ---------- editor ----------
  function fillEditor() {
    var inv = cur();
    document.querySelectorAll("[data-f]").forEach(function (el) { el.value = inv[el.dataset.f] == null ? "" : inv[el.dataset.f]; });
    document.querySelectorAll("[data-biz]").forEach(function (el) { el.value = db.business[el.dataset.biz] || ""; });
    $("paid-box").checked = inv.status === "paid";
    renderItems();
  }

  function renderItems() {
    var inv = cur(), box = $("items");
    box.innerHTML = "";
    inv.items.forEach(function (it, i) {
      var row = document.createElement("div");
      row.className = "item";
      row.innerHTML = '<label>Description<input data-i="desc"></label><label>Qty<input type="number" step="any" min="0" data-i="qty"></label>' +
        '<label>Price<input type="number" step="any" min="0" data-i="price"></label><button type="button" class="x" title="Remove">×</button>' +
        '<label class="exempt"><input type="checkbox" data-i="taxExempt"> no tax on this item</label>';
      row.querySelectorAll("[data-i]").forEach(function (inp) {
        var k = inp.dataset.i;
        if (inp.type === "checkbox") inp.checked = !!it[k]; else inp.value = it[k] == null ? "" : it[k];
        inp.addEventListener("input", function () {
          it[k] = inp.type === "checkbox" ? inp.checked : inp.type === "number" ? Number(inp.value) : inp.value;
          save(); renderPaper();
        });
      });
      row.querySelector(".x").addEventListener("click", function () {
        inv.items.splice(i, 1);
        if (!inv.items.length) inv.items.push({ desc: "", qty: 1, price: 0 });
        save(); renderItems(); renderPaper();
      });
      box.appendChild(row);
    });
  }

  $("editor").addEventListener("input", function (e) {
    var el = e.target, inv = cur();
    if (el.dataset.f) {
      inv[el.dataset.f] = el.type === "number" ? Number(el.value) : el.value;
    } else if (el.dataset.biz) {
      db.business[el.dataset.biz] = el.value;
    } else if (el.id === "paid-box") {
      inv.status = el.checked ? "paid" : "unpaid";
    } else return;
    save(); renderPaper();
  });

  $("add-item").addEventListener("click", function () { cur().items.push({ desc: "", qty: 1, price: 0 }); save(); renderItems(); renderPaper(); });

  // ---------- clients ----------
  function renderClients() {
    var sel = $("client-pick");
    sel.length = 1;
    db.clients.forEach(function (c, i) { sel.add(new Option(c.name, i)); });
  }
  $("client-pick").addEventListener("change", function () {
    var c = db.clients[this.value];
    if (!c) return;
    var inv = cur();
    inv.clientName = c.name; inv.clientAddress = c.address; inv.clientEmail = c.email;
    this.value = ""; save(); fillEditor(); renderPaper();
  });
  $("save-client").addEventListener("click", function () {
    var inv = cur();
    if (!inv.clientName) return alert("Enter a client name first.");
    var existing = db.clients.find(function (c) { return c.name === inv.clientName; });
    var data = { name: inv.clientName, address: inv.clientAddress, email: inv.clientEmail };
    if (existing) Object.assign(existing, data); else db.clients.push(data);
    save(); renderClients();
  });

  // ---------- logo ----------
  $("logo-file").addEventListener("change", function (e) {
    var file = e.target.files[0];
    if (!file) return;
    var img = new Image();
    img.onload = function () {
      // shrink so it fits in localStorage
      var scale = Math.min(1, 400 / img.width, 160 / img.height);
      var c = document.createElement("canvas");
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      db.business.logo = c.toDataURL("image/png");
      save(); renderPaper(); URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(file);
  });
  $("logo-clear").addEventListener("click", function () { db.business.logo = ""; save(); renderPaper(); });

  // ---------- preview ----------
  function renderPaper() {
    var inv = cur(), b = db.business, c = inv.currency, t = Invoice.totals(inv);
    var st = Invoice.status(inv, today());
    var f = function (n) { return esc(Invoice.format(n, c)); };
    var rows = inv.items.map(function (it, i) {
      return "<tr><td>" + esc(it.desc || "") + (it.taxExempt ? ' <small>(no tax)</small>' : "") + '</td><td class="num">' + esc(it.qty) +
        '</td><td class="num">' + f(it.price) + '</td><td class="num">' + f(t.lines[i]) + "</td></tr>";
    }).join("");
    var taxLabel = esc(inv.taxLabel || "Tax");
    $("paper").innerHTML =
      '<div class="inv-head"><div>' + (b.logo ? '<img src="' + b.logo + '" alt="">' : "") +
      "<strong>" + esc(b.name || "Your business name") + '</strong><div class="pre">' + esc(b.address) + "</div>" +
      (b.phone ? "<div>" + esc(b.phone) + "</div>" : "") + (b.email ? "<div>" + esc(b.email) + "</div>" : "") +
      (b.taxId ? "<div>NTN: " + esc(b.taxId) + "</div>" : "") + "</div>" +
      '<div class="inv-title"><h2>INVOICE</h2><div># ' + esc(inv.number) + '</div><span class="badge ' + st + '">' + st + "</span></div></div>" +
      '<div class="meta"><div><h4>Bill to</h4><strong>' + esc(inv.clientName || "-") + '</strong><div class="pre">' + esc(inv.clientAddress) + "</div>" +
      (inv.clientEmail ? "<div>" + esc(inv.clientEmail) + "</div>" : "") + "</div>" +
      '<div><h4>Date</h4>' + esc(inv.date) + '<h4 style="margin-top:10px">Due</h4>' + esc(inv.dueDate || "-") + "</div></div>" +
      '<table class="lines"><thead><tr><th>Description</th><th class="num">Qty</th><th class="num">Price</th><th class="num">Amount</th></tr></thead><tbody>' +
      rows + "</tbody></table>" +
      '<div class="sums"><div><span>Subtotal</span><span>' + f(t.subtotal) + "</span></div>" +
      (t.discount ? "<div><span>Discount" + (inv.discountType === "percent" ? " (" + esc(inv.discount) + "%)" : "") + "</span><span>- " + f(t.discount) + "</span></div>" : "") +
      (Number(inv.taxRate) ? "<div><span>" + taxLabel + " (" + esc(inv.taxRate) + "%)</span><span>" + f(t.tax) + "</span></div>" : "") +
      (t.shipping ? "<div><span>Shipping</span><span>" + f(t.shipping) + "</span></div>" : "") +
      '<div class="grand"><span>Total</span><span>' + f(t.total) + "</span></div>" +
      (t.paid ? "<div><span>Paid</span><span>- " + f(t.paid) + '</span></div><div class="grand"><span>Balance due</span><span>' + f(t.balance) + "</span></div>" : "") +
      "</div>" + (c === "PKR" ? '<div class="words">Rupees ' + esc(Invoice.inWords(t.total)) + " only</div>" : "") +
      '<div class="foot"><div><h4>Payment details</h4><div class="pre">' + esc(b.payment || "-") + "</div></div>" +
      '<div><h4>Notes</h4><div class="pre">' + esc(inv.notes) + "</div></div></div>";
    document.title = inv.number + (inv.clientName ? " - " + inv.clientName : "");
    renderSelect();
  }

  // ---------- list ----------
  function renderSelect() {
    var sel = $("inv-select");
    sel.innerHTML = "";
    db.invoices.slice().reverse().forEach(function (inv) {
      var t = Invoice.totals(inv);
      sel.add(new Option(inv.number + " · " + (inv.clientName || "no client") + " · " + Invoice.format(t.total, inv.currency) + " · " + Invoice.status(inv, today()), inv.id));
    });
    sel.value = db.current;
  }
  function open(id) { db.current = id; save(); fillEditor(); renderPaper(); }

  $("inv-select").addEventListener("change", function () { open(this.value); });
  $("new-btn").addEventListener("click", function () { var inv = blankInvoice(); db.invoices.push(inv); open(inv.id); });
  $("dup-btn").addEventListener("click", function () {
    var copy = JSON.parse(JSON.stringify(cur())), fresh = blankInvoice();
    copy.id = fresh.id; copy.number = fresh.number; copy.date = fresh.date; copy.dueDate = fresh.dueDate; copy.status = "unpaid"; copy.amountPaid = 0;
    db.invoices.push(copy); open(copy.id);
  });
  $("del-btn").addEventListener("click", function () {
    if (!confirm("Delete invoice " + cur().number + "?")) return;
    db.invoices = db.invoices.filter(function (i) { return i.id !== db.current; });
    if (!db.invoices.length) db.invoices.push(blankInvoice());
    open(db.invoices[db.invoices.length - 1].id);
  });
  $("print-btn").addEventListener("click", function () { window.print(); });
  $("export-btn").addEventListener("click", function () {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(db, null, 2)], { type: "application/json" }));
    a.download = "invoices-" + today() + ".json"; a.click();
  });
  $("import-file").addEventListener("change", function (e) {
    var file = e.target.files[0];
    if (!file) return;
    file.text().then(function (txt) {
      var d = JSON.parse(txt);
      if (!Array.isArray(d.invoices) || !d.business) throw new Error();
      if (!confirm("Replace all current invoices with " + d.invoices.length + " from the file?")) return;
      db = d; if (!db.invoices.length) db.invoices.push(blankInvoice());
      open(db.current || db.invoices[0].id); renderClients();
    }).catch(function () { alert("That is not an Invoice Maker export."); });
    e.target.value = "";
  });

  var curSel = $("currency");
  Object.keys(Invoice.CURRENCIES).forEach(function (k) { curSel.add(new Option(k, k)); });
  if (!db.invoices.length) db.invoices.push(blankInvoice());
  if (!cur()) db.current = db.invoices[db.invoices.length - 1].id;
  if (!db.business.name) $("biz-box").open = true;
  renderClients();
  open(db.current);
  if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js");
})();
