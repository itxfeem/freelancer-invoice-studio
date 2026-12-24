/**
 * app.js — DOM layer. All maths/validation lives in logic.js (tested);
 * this file only reads the form, renders, and persists to localStorage.
 */
(function () {
  "use strict";
  var L = window.InvoiceLogic;
  var DOCS_KEY = "fis.documents.v1";
  var SETTINGS_KEY = "fis.settings.v1";
  var $ = function (id) { return document.getElementById(id); };

  var docs = load(DOCS_KEY, []);
  var editingId = null;

  function load(key, fallback) {
    try { var v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; }
    catch (e) { return fallback; }
  }
  function save(key, value) { localStorage.setItem(key, JSON.stringify(value)); }
  function today() { return new Date().toISOString().slice(0, 10); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function uid() { return "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  /* ---------------- form <-> document ---------------- */
  function readItems() {
    return Array.prototype.map.call(document.querySelectorAll(".item-row"), function (row) {
      return {
        description: row.querySelector(".i-desc").value.trim(),
        quantity: Number(row.querySelector(".i-qty").value),
        rate: Number(row.querySelector(".i-rate").value),
      };
    });
  }

  function readForm() {
    return {
      id: editingId || uid(),
      type: $("f-type").value,
      number: $("f-number").value.trim(),
      status: $("f-status").value,
      currency: $("f-currency").value,
      exchangeRate: Number($("f-rate").value) || 0,
      issueDate: $("f-issue").value,
      dueDate: $("f-due").value,
      fromName: $("f-from-name").value.trim(),
      fromEmail: $("f-from-email").value.trim(),
      fromPhone: $("f-from-phone").value.trim(),
      fromAddress: $("f-from-address").value.trim(),
      clientName: $("f-client-name").value.trim(),
      clientEmail: $("f-client-email").value.trim(),
      clientPhone: $("f-client-phone").value.trim(),
      clientAddress: $("f-client-address").value.trim(),
      items: readItems(),
      discountType: $("f-discount-type").value,
      discountValue: Number($("f-discount").value) || 0,
      taxRate: Number($("f-tax").value) || 0,
      notes: $("f-notes").value.trim(),
      payment: {
        bank: { on: $("pay-bank-on").checked, name: $("pay-bank-name").value.trim(),
                title: $("pay-bank-title").value.trim(), iban: $("pay-bank-iban").value.trim() },
        jazzcash: { on: $("pay-jazz-on").checked, number: $("pay-jazz-number").value.trim(),
                    title: $("pay-jazz-title").value.trim() },
        easypaisa: { on: $("pay-easy-on").checked, number: $("pay-easy-number").value.trim(),
                     title: $("pay-easy-title").value.trim() },
      },
    };
  }

  function addItemRow(item) {
    item = item || { description: "", quantity: 1, rate: 0 };
    var row = document.createElement("div");
    row.className = "item-row";
    row.innerHTML =
      '<input class="i-desc" type="text" placeholder="Service / product" aria-label="Item description">' +
      '<input class="i-qty" type="number" min="0" step="0.01" aria-label="Quantity">' +
      '<input class="i-rate" type="number" min="0" step="0.01" aria-label="Rate">' +
      '<span class="item-amount">—</span>' +
      '<button type="button" class="btn small danger i-remove" aria-label="Remove item">✕</button>';
    row.querySelector(".i-desc").value = item.description || "";
    row.querySelector(".i-qty").value = item.quantity == null ? 1 : item.quantity;
    row.querySelector(".i-rate").value = item.rate == null ? 0 : item.rate;
    row.querySelector(".i-remove").addEventListener("click", function () {
      row.remove(); refresh();
    });
    $("items").appendChild(row);
  }

  function fillForm(doc) {
    editingId = doc.id || null;
    $("editor-mode").textContent = editingId ? "Editing " + (doc.number || "") : "New";
    $("f-type").value = doc.type || "invoice";
    $("f-number").value = doc.number || "";
    $("f-status").value = doc.status || "draft";
    $("f-currency").value = doc.currency || "PKR";
    $("f-rate").value = doc.exchangeRate || "";
    $("f-issue").value = doc.issueDate || today();
    $("f-due").value = doc.dueDate || "";
    $("f-from-name").value = doc.fromName || "";
    $("f-from-email").value = doc.fromEmail || "";
    $("f-from-phone").value = doc.fromPhone || "";
    $("f-from-address").value = doc.fromAddress || "";
    $("f-client-name").value = doc.clientName || "";
    $("f-client-email").value = doc.clientEmail || "";
    $("f-client-phone").value = doc.clientPhone || "";
    $("f-client-address").value = doc.clientAddress || "";
    $("f-discount-type").value = doc.discountType || "percent";
    $("f-discount").value = doc.discountValue || 0;
    $("f-tax").value = doc.taxRate || 0;
    $("f-notes").value = doc.notes || "";
    var p = doc.payment || {};
    var bank = p.bank || {}, jazz = p.jazzcash || {}, easy = p.easypaisa || {};
    $("pay-bank-on").checked = bank.on !== false;
    $("pay-bank-name").value = bank.name || "";
    $("pay-bank-title").value = bank.title || "";
    $("pay-bank-iban").value = bank.iban || "";
    $("pay-jazz-on").checked = jazz.on !== false;
    $("pay-jazz-number").value = jazz.number || "";
    $("pay-jazz-title").value = jazz.title || "";
    $("pay-easy-on").checked = easy.on !== false;
    $("pay-easy-number").value = easy.number || "";
    $("pay-easy-title").value = easy.title || "";
    $("items").innerHTML = "";
    (doc.items && doc.items.length ? doc.items : [null]).forEach(addItemRow);
    refresh();
  }

  function settingsFrom(doc) {
    return { fromName: doc.fromName, fromEmail: doc.fromEmail, fromPhone: doc.fromPhone,
             fromAddress: doc.fromAddress, payment: doc.payment };
  }

  function newDocument(type) {
    var s = load(SETTINGS_KEY, {});
    var issue = today();
    var due = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
    fillForm(Object.assign({}, s, {
      id: null, type: type, status: "draft", currency: "PKR", exchangeRate: "",
      number: L.nextNumber(type, docs), issueDate: issue, dueDate: due,
      clientName: "", clientEmail: "", clientPhone: "", clientAddress: "",
      items: [{ description: "", quantity: 1, rate: 0 }],
      discountType: "percent", discountValue: 0, taxRate: 0, notes: "",
    }));
    $("save-msg").textContent = "";
    $("f-client-name").focus();
  }

  /* ---------------- rendering ---------------- */
  function moneyMap(map) {
    var keys = Object.keys(map);
    return keys.length
      ? keys.map(function (c) { return L.formatMoney(map[c], c); }).join(" · ")
      : "—";
  }

  function renderStats() {
    var s = L.summarize(docs, today());
    var cards = [
      [s.total, "documents (" + s.invoices + " invoices · " + s.quotes + " quotes)"],
      [moneyMap(s.outstandingByCurrency), "outstanding (sent / overdue)"],
      [moneyMap(s.paidByCurrency), "collected (paid invoices)"],
      [s.overdue, "overdue"],
    ];
    $("stats").innerHTML = cards.map(function (c) {
      return '<div class="stat"><b>' + esc(c[0]) + "</b><span>" + esc(c[1]) + "</span></div>";
    }).join("");
  }

  function renderList() {
    var filtered = L.filterDocuments(docs, {
      query: $("filter-query").value,
      type: $("filter-type").value,
      status: $("filter-status").value,
    }, today()).slice().sort(function (a, b) {
      return String(b.issueDate).localeCompare(String(a.issueDate));
    });
    $("doc-list-empty").hidden = filtered.length > 0;
    $("doc-list").innerHTML = filtered.map(function (d) {
      var status = L.effectiveStatus(d, today());
      var total = L.computeTotals(d.items, d).total;
      return '<div class="doc-row' + (d.id === editingId ? " active" : "") + '" data-id="' + esc(d.id) + '">' +
        "<div><strong>" + esc(d.number || "(no number)") + "</strong> " +
        '<span class="pill ' + esc(status) + '">' + esc(status) + "</span>" +
        '<div class="meta">' + esc(d.type) + " · " + esc(d.clientName) + " · issued " + esc(d.issueDate) +
        (d.dueDate ? " · due " + esc(d.dueDate) : "") + "</div></div>" +
        '<div class="amount">' + esc(L.formatMoney(total, d.currency)) + "</div>" +
        '<div class="doc-actions">' +
        '<button type="button" class="btn small" data-act="edit">Edit</button>' +
        '<button type="button" class="btn small" data-act="duplicate">Duplicate</button>' +
        (d.type === "invoice" && status !== "paid"
          ? '<button type="button" class="btn small" data-act="paid">Mark paid</button>' : "") +
        '<button type="button" class="btn small" data-act="print">Print</button>' +
        '<button type="button" class="btn small danger" data-act="delete">Delete</button>' +
        "</div></div>";
    }).join("");
  }

  function paymentBoxes(doc) {
    var p = doc.payment || {}, boxes = [];
    if (p.bank && p.bank.on)
      boxes.push(["🏦 Bank transfer", [p.bank.name, p.bank.title, p.bank.iban].filter(Boolean).join("\n") || "Add bank details in the editor"]);
    if (p.jazzcash && p.jazzcash.on)
      boxes.push(["📱 JazzCash", [p.jazzcash.number, p.jazzcash.title].filter(Boolean).join("\n") || "Add JazzCash number in the editor"]);
    if (p.easypaisa && p.easypaisa.on)
      boxes.push(["📱 Easypaisa", [p.easypaisa.number, p.easypaisa.title].filter(Boolean).join("\n") || "Add Easypaisa number in the editor"]);
    if (!boxes.length) return "";
    return "<h3>Payment methods</h3><div class=\"pay-grid\">" + boxes.map(function (b) {
      return '<div class="pay-box"><b>' + esc(b[0]) + "</b><span>" + esc(b[1]) + "</span></div>";
    }).join("") + "</div>";
  }

  function renderPreview(doc) {
    var t = L.computeTotals(doc.items, doc);
    var status = L.effectiveStatus(doc, today());
    var converted = "";
    if (doc.currency !== "PKR" && Number(doc.exchangeRate) > 0) {
      converted = "<div><span>≈ in PKR @ " + esc(doc.exchangeRate) + "</span><span>" +
        esc(L.formatMoney(L.convertToPKR(t.total, doc.exchangeRate), "PKR")) + "</span></div>";
    }
    var rows = doc.items.map(function (item, i) {
      return "<tr><td>" + esc(item.description || "—") + '</td><td class="num">' + esc(item.quantity) +
        '</td><td class="num">' + esc(L.formatMoney(item.rate, doc.currency)) +
        '</td><td class="num">' + esc(L.formatMoney(t.lines[i], doc.currency)) + "</td></tr>";
    }).join("");
    $("preview").innerHTML =
      '<span class="stamp ' + esc(status) + '">' + esc(status) + "</span>" +
      '<div class="sheet-head"><div><p class="doc-kind">' + esc(doc.type) + "</p>" +
      '<p class="doc-number">' + esc(doc.number || "") + " · Issued " + esc(doc.issueDate || "—") +
      (doc.dueDate ? " · " + (doc.type === "quote" ? "Valid until " : "Due ") + esc(doc.dueDate) : "") + "</p></div>" +
      '<div class="brand">' + esc(doc.fromName || "Your business") + "</div></div>" +
      '<div class="parties"><div><h3>From</h3><p>' +
      esc([doc.fromName, doc.fromEmail, doc.fromPhone, doc.fromAddress].filter(Boolean).join("\n") || "—") +
      '</p></div><div><h3>' + (doc.type === "quote" ? "Prepared for" : "Billed to") + "</h3><p>" +
      esc([doc.clientName, doc.clientEmail, doc.clientPhone, doc.clientAddress].filter(Boolean).join("\n") || "—") +
      "</p></div></div>" +
      "<table><thead><tr><th>Description</th><th class=\"num\">Qty</th><th class=\"num\">Rate</th><th class=\"num\">Amount</th></tr></thead><tbody>" +
      rows + "</tbody></table>" +
      '<div class="sheet-totals">' +
      "<div><span>Subtotal</span><span>" + esc(L.formatMoney(t.subtotal, doc.currency)) + "</span></div>" +
      (t.discount ? "<div><span>Discount</span><span>−" + esc(L.formatMoney(t.discount, doc.currency)) + "</span></div>" : "") +
      (t.tax ? "<div><span>Tax (" + esc(t.taxRate) + "%)</span><span>" + esc(L.formatMoney(t.tax, doc.currency)) + "</span></div>" : "") +
      '<div class="grand"><span>Total (' + esc(doc.currency) + ")</span><span>" + esc(L.formatMoney(t.total, doc.currency)) + "</span></div>" +
      converted + "</div>" +
      '<p class="words"><strong>Amount in words:</strong> ' + esc(L.amountInWords(t.total, doc.currency)) + "</p>" +
      paymentBoxes(doc) +
      (doc.notes ? "<h3>Notes</h3><p>" + esc(doc.notes) + "</p>" : "") +
      '<p class="hint">Thank you for your business.</p>';
  }

  function refresh() {
    var doc = readForm();
    var foreign = doc.currency !== "PKR";
    $("rate-wrap").hidden = !foreign;
    $("rate-cur").textContent = doc.currency;
    $("due-label").textContent = doc.type === "quote" ? "Valid until" : "Due date";
    var t = L.computeTotals(doc.items, doc);
    Array.prototype.forEach.call(document.querySelectorAll(".item-row"), function (row, i) {
      row.querySelector(".item-amount").textContent = L.formatMoney(t.lines[i] || 0, doc.currency);
    });
    var hint = $("converted-hint");
    if (foreign && Number(doc.exchangeRate) > 0) {
      hint.hidden = false;
      hint.textContent = "Total " + L.formatMoney(t.total, doc.currency) + " ≈ " +
        L.formatMoney(L.convertToPKR(t.total, doc.exchangeRate), "PKR") +
        " at your manual rate (1 " + doc.currency + " = " + doc.exchangeRate + " PKR).";
    } else hint.hidden = true;
    renderPreview(doc);
    renderStats();
    renderList();
  }

  /* ---------------- actions ---------------- */
  function showErrors(errors) {
    var box = $("form-errors");
    var msgs = Object.keys(errors).map(function (k) { return errors[k]; });
    box.hidden = msgs.length === 0;
    box.innerHTML = msgs.length
      ? "<strong>Please fix:</strong><ul>" + msgs.map(function (m) {
          return "<li>" + esc(m) + "</li>"; }).join("") + "</ul>"
      : "";
    return msgs.length === 0;
  }

  $("editor").addEventListener("submit", function (e) {
    e.preventDefault();
    var doc = readForm();
    if (!doc.number) doc.number = L.nextNumber(doc.type, docs);
    var v = L.validateDocument(doc);
    if (!showErrors(v.errors)) { $("save-msg").textContent = ""; return; }
    var i = docs.findIndex(function (d) { return d.id === doc.id; });
    if (i >= 0) docs[i] = doc; else docs.push(doc);
    editingId = doc.id;
    save(DOCS_KEY, docs);
    save(SETTINGS_KEY, settingsFrom(doc)); // remember From + payment details
    $("f-number").value = doc.number;
    $("editor-mode").textContent = "Editing " + doc.number;
    $("save-msg").textContent = "Saved " + doc.number + " ✓ (stored in this browser)";
    refresh();
  });

  $("editor").addEventListener("input", refresh);
  $("editor").addEventListener("change", refresh);
  ["filter-query", "filter-type", "filter-status"].forEach(function (id) {
    $(id).addEventListener("input", renderList);
    $(id).addEventListener("change", renderList);
  });
  $("btn-add-item").addEventListener("click", function () { addItemRow(); refresh(); });
  $("btn-new-invoice").addEventListener("click", function () { newDocument("invoice"); });
  $("btn-new-quote").addEventListener("click", function () { newDocument("quote"); });
  $("btn-reset").addEventListener("click", function () { newDocument($("f-type").value); });
  $("btn-print").addEventListener("click", function () { window.print(); });

  $("doc-list").addEventListener("click", function (e) {
    var btn = e.target.closest("button[data-act]");
    if (!btn) return;
    var id = btn.closest(".doc-row").dataset.id;
    var doc = docs.find(function (d) { return d.id === id; });
    if (!doc) return;
    var act = btn.dataset.act;
    if (act === "edit" || act === "print") {
      fillForm(JSON.parse(JSON.stringify(doc)));
      if (act === "print") setTimeout(function () { window.print(); }, 50);
    } else if (act === "duplicate") {
      var copy = JSON.parse(JSON.stringify(doc));
      copy.id = uid(); copy.status = "draft";
      copy.number = L.nextNumber(copy.type, docs);
      copy.issueDate = today();
      docs.push(copy); save(DOCS_KEY, docs); fillForm(copy);
      $("save-msg").textContent = "Duplicated as " + copy.number + " (draft) ✓";
    } else if (act === "paid") {
      doc.status = "paid"; save(DOCS_KEY, docs);
      if (editingId === doc.id) $("f-status").value = "paid";
      refresh();
    } else if (act === "delete") {
      if (!window.confirm("Delete " + (doc.number || "this document") + "? This cannot be undone.")) return;
      docs = docs.filter(function (d) { return d.id !== id; });
      save(DOCS_KEY, docs);
      if (editingId === id) newDocument("invoice"); else refresh();
    }
  });

  $("btn-export").addEventListener("click", function () {
    var blob = new Blob([JSON.stringify({ app: "freelancer-invoice-studio", version: 1, documents: docs }, null, 2)],
      { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "invoices-export-" + today() + ".json";
    a.click();
    URL.revokeObjectURL(a.href);
  });

  $("file-import").addEventListener("change", function (e) {
    var file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    file.text().then(function (text) {
      var imported = L.parseImport(text); // throws with a readable reason
      var byId = {};
      docs.forEach(function (d) { byId[d.id] = d; });
      imported.forEach(function (d) {
        if (!d.id || byId[d.id]) d.id = uid(); // never silently overwrite
        docs.push(d);
      });
      save(DOCS_KEY, docs);
      refresh();
      window.alert("Imported " + imported.length + " document(s) ✓");
    }).catch(function (err) { window.alert("Import failed: " + err.message); });
  });

  $("btn-sample").addEventListener("click", function () {
    if (docs.length && !window.confirm("Add 3 sample documents to your history?")) return;
    var s = load(SETTINGS_KEY, {});
    var base = Object.assign({
      fromName: "Faheem — Web & App Developer", fromEmail: "you@example.com",
      fromPhone: "+92 3XX XXXXXXX", fromAddress: "Lahore, Pakistan",
      payment: {
        bank: { on: true, name: "Your bank name", title: "Your account title", iban: "PK00 XXXX 0000 0000 0000 0000" },
        jazzcash: { on: true, number: "03XX-XXXXXXX", title: "Your name" },
        easypaisa: { on: true, number: "03XX-XXXXXXX", title: "Your name" },
      },
    }, s.fromName ? s : {});
    var samples = [
      Object.assign({}, base, { id: uid(), type: "invoice", status: "paid", currency: "PKR",
        number: L.nextNumber("invoice", docs), issueDate: today(), dueDate: today(),
        clientName: "Sample Client — Local Shop (fictional)", clientEmail: "client@example.com",
        items: [{ description: "Business website (5 pages)", quantity: 1, rate: 45000 },
                { description: "Monthly maintenance", quantity: 1, rate: 8000 }],
        discountType: "percent", discountValue: 5, taxRate: 0,
        notes: "Sample data — edit or delete me. Payment received, thank you!" }),
      Object.assign({}, base, { id: uid(), type: "invoice", status: "sent", currency: "USD",
        exchangeRate: 280, number: L.nextNumber("invoice", docs.concat([{}])),
        issueDate: today(), dueDate: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10),
        clientName: "Sample Client — Overseas Startup (fictional)", clientEmail: "hello@example.com",
        items: [{ description: "Mobile app UI screens", quantity: 6, rate: 40 },
                { description: "API integration", quantity: 4, rate: 35 }],
        discountType: "percent", discountValue: 0, taxRate: 0,
        notes: "Sample data. USD total converted at the manual rate shown." }),
      Object.assign({}, base, { id: uid(), type: "quote", status: "sent", currency: "PKR",
        number: L.nextNumber("quote", docs), issueDate: today(),
        dueDate: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10),
        clientName: "Sample Client — Café (fictional)", clientEmail: "",
        items: [{ description: "Online ordering setup", quantity: 1, rate: 60000 },
                { description: "Staff training session", quantity: 2, rate: 5000 }],
        discountType: "fixed", discountValue: 5000, taxRate: 5,
        notes: "Sample quote — valid for 30 days." }),
    ];
    // Guarantee unique numbers even when samples are loaded twice.
    samples.forEach(function (d) { d.number = L.nextNumber(d.type, docs); docs.push(d); });
    save(DOCS_KEY, docs);
    fillForm(JSON.parse(JSON.stringify(samples[0])));
    $("save-msg").textContent = "Sample data loaded — clients are fictional; replace payment placeholders with your real details.";
  });

  /* ---------------- boot ---------------- */
  if (docs.length) fillForm(JSON.parse(JSON.stringify(docs[docs.length - 1])));
  else newDocument("invoice");
})();
