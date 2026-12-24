/**
 * logic.js — pure business logic for Freelancer Invoice & Quote Studio.
 * No DOM, no storage, no network: every function here is deterministic and
 * unit-tested in Node (tests/logic.test.js). Loaded in the browser as a
 * classic script (window.InvoiceLogic) and in Node via module.exports.
 */
(function (global) {
  "use strict";

  var CURRENCIES = {
    PKR: { code: "PKR", symbol: "Rs", name: "Pakistani Rupee", minor: "Paisa" },
    USD: { code: "USD", symbol: "$", name: "US Dollar", minor: "Cents" },
    EUR: { code: "EUR", symbol: "€", name: "Euro", minor: "Cents" },
  };
  var STATUSES = ["draft", "sent", "paid", "overdue", "accepted", "declined", "cancelled"];
  var DOC_TYPES = ["invoice", "quote"];

  function round2(n) {
    // Avoid 1.005-style binary float surprises at the cent level.
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  }

  function isFiniteNumber(v) {
    return typeof v === "number" && Number.isFinite(v);
  }

  /** Line total for one item; invalid numbers count as 0. */
  function lineTotal(item) {
    if (!item) return 0;
    var qty = Number(item.quantity);
    var rate = Number(item.rate);
    if (!Number.isFinite(qty) || !Number.isFinite(rate)) return 0;
    return round2(qty * rate);
  }

  /**
   * Totals for a document.
   * Order of operations (documented, tested): subtotal -> discount ->
   * tax on the discounted amount -> total. Discount is clamped to the
   * subtotal so a total can never go negative from discount alone.
   */
  function computeTotals(items, options) {
    var opts = options || {};
    var list = Array.isArray(items) ? items : [];
    var lines = list.map(lineTotal);
    var subtotal = round2(lines.reduce(function (a, b) { return a + b; }, 0));

    var discountType = opts.discountType === "fixed" ? "fixed" : "percent";
    var discountValue = Number(opts.discountValue);
    if (!Number.isFinite(discountValue) || discountValue < 0) discountValue = 0;
    var discount = discountType === "percent"
      ? round2(subtotal * Math.min(discountValue, 100) / 100)
      : round2(Math.min(discountValue, subtotal));

    var taxRate = Number(opts.taxRate);
    if (!Number.isFinite(taxRate) || taxRate < 0) taxRate = 0;
    var taxable = round2(subtotal - discount);
    var tax = round2(taxable * taxRate / 100);
    var total = round2(taxable + tax);

    return { lines: lines, subtotal: subtotal, discount: discount,
             taxable: taxable, taxRate: taxRate, tax: tax, total: total };
  }

  /**
   * Manual exchange-rate conversion. `rate` means: 1 unit of the document
   * currency = `rate` PKR (e.g. USD with rate 280). Converting a PKR amount
   * into the foreign currency divides instead. No live rates are fetched —
   * the freelancer types the rate they agreed with the client.
   */
  function convertFromPKR(amountPKR, rate) {
    var r = Number(rate);
    if (!Number.isFinite(r) || r <= 0) return null;
    return round2(Number(amountPKR) / r);
  }
  function convertToPKR(amount, rate) {
    var r = Number(rate);
    if (!Number.isFinite(r) || r <= 0) return null;
    return round2(Number(amount) * r);
  }

  function formatMoney(amount, currency) {
    var c = CURRENCIES[currency] || CURRENCIES.PKR;
    var n = Number(amount);
    if (!Number.isFinite(n)) n = 0;
    var sign = n < 0 ? "-" : "";
    var abs = Math.abs(round2(n));
    var parts = abs.toFixed(2).split(".");
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return sign + c.symbol + " " + parts.join(".");
  }

  /* ---------------- amount in words (English) ---------------- */
  var ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
    "Seventeen", "Eighteen", "Nineteen"];
  var TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  var SCALES = ["", "Thousand", "Million", "Billion", "Trillion"];

  function threeDigits(n) {
    var out = [];
    if (n >= 100) { out.push(ONES[Math.floor(n / 100)], "Hundred"); n %= 100; }
    if (n >= 20) {
      out.push(TENS[Math.floor(n / 10)]);
      if (n % 10) out.push(ONES[n % 10]);
    } else if (n > 0) out.push(ONES[n]);
    return out.join(" ");
  }

  function integerInWords(n) {
    if (n === 0) return "Zero";
    var groups = [];
    var scale = 0;
    while (n > 0) {
      var chunk = n % 1000;
      if (chunk) groups.unshift(threeDigits(chunk) + (SCALES[scale] ? " " + SCALES[scale] : ""));
      n = Math.floor(n / 1000);
      scale += 1;
    }
    return groups.join(" ");
  }

  /**
   * e.g. amountInWords(1250.50, "PKR") ->
   * "One Thousand Two Hundred Fifty Rupees and Fifty Paisa Only"
   * Currency names pluralise simply (Rupee->Rupees, Dollar->Dollars, Euro->Euros).
   */
  function amountInWords(amount, currency) {
    var c = CURRENCIES[currency] || CURRENCIES.PKR;
    var n = Number(amount);
    if (!Number.isFinite(n)) return "";
    var negative = n < 0;
    n = round2(Math.abs(n));
    var whole = Math.floor(n);
    var minor = Math.round((n - whole) * 100);
    if (minor === 100) { whole += 1; minor = 0; }
    var unit = c.name.split(" ").pop(); // Rupee / Dollar / Euro
    var unitWord = whole === 1 ? unit : unit + "s";
    var text = integerInWords(whole) + " " + unitWord;
    if (minor > 0) text += " and " + integerInWords(minor) + " " + c.minor;
    return (negative ? "Minus " : "") + text + " Only";
  }

  /* ---------------- dates & status ---------------- */
  function isValidDateString(s) {
    if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var d = new Date(s + "T00:00:00Z");
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }

  /** Overdue only applies to unpaid, un-cancelled invoices past due date. */
  function isOverdue(doc, today) {
    if (!doc || doc.type !== "invoice") return false;
    if (["paid", "cancelled", "draft"].indexOf(doc.status) !== -1) return false;
    if (!isValidDateString(doc.dueDate) || !isValidDateString(today)) return false;
    return doc.dueDate < today;
  }

  function effectiveStatus(doc, today) {
    if (!doc) return "draft";
    return isOverdue(doc, today) ? "overdue" : (doc.status || "draft");
  }

  /* ---------------- validation ---------------- */
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function validateDocument(doc) {
    var errors = {};
    var d = doc || {};
    if (DOC_TYPES.indexOf(d.type) === -1) errors.type = "Type must be invoice or quote.";
    if (!d.clientName || !String(d.clientName).trim()) errors.clientName = "Client name is required.";
    if (d.clientEmail && !EMAIL_RE.test(String(d.clientEmail).trim()))
      errors.clientEmail = "Client email looks invalid.";
    if (d.fromEmail && !EMAIL_RE.test(String(d.fromEmail).trim()))
      errors.fromEmail = "Your email looks invalid.";
    if (!isValidDateString(d.issueDate)) errors.issueDate = "Issue date is required (YYYY-MM-DD).";
    if (d.dueDate) {
      if (!isValidDateString(d.dueDate)) errors.dueDate = "Due date must be YYYY-MM-DD.";
      else if (isValidDateString(d.issueDate) && d.dueDate < d.issueDate)
        errors.dueDate = "Due date cannot be before the issue date.";
    }
    if (!CURRENCIES[d.currency]) errors.currency = "Currency must be PKR, USD or EUR.";
    if (d.currency && d.currency !== "PKR") {
      var rate = Number(d.exchangeRate);
      if (!Number.isFinite(rate) || rate <= 0)
        errors.exchangeRate = "Enter a manual exchange rate (1 " + d.currency + " = ? PKR).";
    }
    var tax = Number(d.taxRate || 0);
    if (!Number.isFinite(tax) || tax < 0 || tax > 100) errors.taxRate = "Tax rate must be between 0 and 100%.";
    var dv = Number(d.discountValue || 0);
    if (!Number.isFinite(dv) || dv < 0) errors.discountValue = "Discount cannot be negative.";
    else if (d.discountType !== "fixed" && dv > 100) errors.discountValue = "Percentage discount cannot exceed 100%.";

    if (!Array.isArray(d.items) || d.items.length === 0) {
      errors.items = "Add at least one item.";
    } else {
      d.items.forEach(function (item, i) {
        if (!item || !String(item.description || "").trim())
          errors["items." + i + ".description"] = "Item " + (i + 1) + " needs a description.";
        var q = Number(item && item.quantity);
        if (!Number.isFinite(q) || q <= 0)
          errors["items." + i + ".quantity"] = "Item " + (i + 1) + " quantity must be above 0.";
        var r = Number(item && item.rate);
        if (!Number.isFinite(r) || r < 0)
          errors["items." + i + ".rate"] = "Item " + (i + 1) + " rate cannot be negative.";
      });
    }
    return { valid: Object.keys(errors).length === 0, errors: errors };
  }

  /* ---------------- numbering, search, summary ---------------- */
  /** Next number like INV-2026-003 / QUO-2026-001 based on existing docs. */
  function nextNumber(type, docs, year) {
    var prefix = type === "quote" ? "QUO" : "INV";
    var y = year || new Date().getFullYear();
    var max = 0;
    (docs || []).forEach(function (d) {
      var m = d && typeof d.number === "string" &&
        d.number.match(new RegExp("^" + prefix + "-" + y + "-(\\d+)$"));
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    return prefix + "-" + y + "-" + String(max + 1).padStart(3, "0");
  }

  function filterDocuments(docs, filters, today) {
    var f = filters || {};
    var q = String(f.query || "").trim().toLowerCase();
    return (docs || []).filter(function (d) {
      if (f.type && f.type !== "all" && d.type !== f.type) return false;
      if (f.status && f.status !== "all" && effectiveStatus(d, today) !== f.status) return false;
      if (!q) return true;
      var hay = [d.number, d.clientName, d.clientEmail, d.status, d.currency]
        .concat((d.items || []).map(function (i) { return i.description; }))
        .join(" ").toLowerCase();
      return hay.indexOf(q) !== -1;
    });
  }

  /**
   * Counts + money totals. Totals are kept per currency — adding PKR and
   * USD together without a rate would be meaningless, so we never do it.
   */
  function summarize(docs, today) {
    var out = { total: 0, invoices: 0, quotes: 0, paid: 0, overdue: 0,
                outstandingByCurrency: {}, paidByCurrency: {} };
    (docs || []).forEach(function (d) {
      out.total += 1;
      if (d.type === "quote") out.quotes += 1; else out.invoices += 1;
      var status = effectiveStatus(d, today);
      if (status === "overdue") out.overdue += 1;
      var total = computeTotals(d.items, d).total;
      var cur = CURRENCIES[d.currency] ? d.currency : "PKR";
      if (d.type === "invoice" && status === "paid") {
        out.paid += 1;
        out.paidByCurrency[cur] = round2((out.paidByCurrency[cur] || 0) + total);
      } else if (d.type === "invoice" && ["sent", "overdue"].indexOf(status) !== -1) {
        out.outstandingByCurrency[cur] = round2((out.outstandingByCurrency[cur] || 0) + total);
      }
    });
    return out;
  }

  /* ---------------- import ---------------- */
  /**
   * Parse an exported JSON file: either a bare array or {documents:[...]}.
   * Every document must pass validateDocument; throws with a readable
   * message naming the first bad document instead of importing junk.
   */
  function parseImport(text) {
    var data;
    try { data = JSON.parse(text); }
    catch (e) { throw new Error("That file is not valid JSON."); }
    var docs = Array.isArray(data) ? data : data && data.documents;
    if (!Array.isArray(docs)) throw new Error("Expected a JSON array or an object with a \"documents\" array.");
    docs.forEach(function (d, i) {
      var v = validateDocument(d);
      if (!v.valid) {
        var first = Object.keys(v.errors)[0];
        throw new Error("Document " + (i + 1) + " (" + (d && d.number || "unnumbered") + "): " + v.errors[first]);
      }
    });
    return docs;
  }

  var api = { CURRENCIES: CURRENCIES, STATUSES: STATUSES, DOC_TYPES: DOC_TYPES,
    round2: round2, lineTotal: lineTotal, computeTotals: computeTotals,
    convertFromPKR: convertFromPKR, convertToPKR: convertToPKR,
    formatMoney: formatMoney, amountInWords: amountInWords,
    isValidDateString: isValidDateString, isOverdue: isOverdue,
    effectiveStatus: effectiveStatus, validateDocument: validateDocument,
    nextNumber: nextNumber, filterDocuments: filterDocuments,
    summarize: summarize, parseImport: parseImport, isFiniteNumber: isFiniteNumber };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.InvoiceLogic = api;
})(typeof window !== "undefined" ? window : globalThis);
