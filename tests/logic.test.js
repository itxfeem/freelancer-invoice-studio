"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../js/logic.js");

const validDoc = () => ({
  type: "invoice", number: "INV-2026-001", status: "sent",
  clientName: "Acme Studio", clientEmail: "hello@acme.example",
  issueDate: "2026-12-01", dueDate: "2026-12-15", currency: "PKR",
  exchangeRate: 1, taxRate: 0, discountType: "percent", discountValue: 0,
  items: [{ description: "Landing page", quantity: 1, rate: 50000 }],
});

test("computeTotals: subtotal, percent discount, tax on discounted amount", () => {
  const t = L.computeTotals(
    [{ description: "a", quantity: 2, rate: 100 }, { description: "b", quantity: 1, rate: 50 }],
    { discountType: "percent", discountValue: 10, taxRate: 10 });
  assert.deepEqual(
    { lines: t.lines, subtotal: t.subtotal, discount: t.discount, taxable: t.taxable, tax: t.tax, total: t.total },
    { lines: [200, 50], subtotal: 250, discount: 25, taxable: 225, tax: 22.5, total: 247.5 });
});

test("computeTotals: fixed discount is clamped to subtotal, never negative", () => {
  const t = L.computeTotals([{ description: "a", quantity: 1, rate: 100 }],
    { discountType: "fixed", discountValue: 500, taxRate: 10 });
  assert.equal(t.discount, 100); assert.equal(t.total, 0);
});

test("computeTotals: empty / junk input is safe", () => {
  assert.equal(L.computeTotals([], {}).total, 0);
  assert.equal(L.computeTotals(null, null).total, 0);
  assert.equal(L.computeTotals([{ quantity: "x", rate: NaN }], { taxRate: -5 }).total, 0);
  assert.equal(L.computeTotals([{ quantity: 3, rate: 33.333 }], {}).subtotal, 100);
});

test("manual exchange conversion both ways, invalid rate -> null", () => {
  assert.equal(L.convertToPKR(100, 280), 28000);
  assert.equal(L.convertFromPKR(28000, 280), 100);
  assert.equal(L.convertToPKR(100, 0), null);
  assert.equal(L.convertFromPKR(100, -1), null);
});

test("formatMoney: symbols, grouping, negatives, unknown currency falls back to PKR", () => {
  assert.equal(L.formatMoney(1234567.5, "PKR"), "Rs 1,234,567.50");
  assert.equal(L.formatMoney(99, "USD"), "$ 99.00");
  assert.equal(L.formatMoney(-5.1, "EUR"), "-€ 5.10");
  assert.equal(L.formatMoney("junk", "XXX"), "Rs 0.00");
});

test("amountInWords: zero, ones, hundreds, thousands, millions, minor units", () => {
  assert.equal(L.amountInWords(0, "PKR"), "Zero Rupees Only");
  assert.equal(L.amountInWords(1, "USD"), "One Dollar Only");
  assert.equal(L.amountInWords(115, "EUR"), "One Hundred Fifteen Euros Only");
  assert.equal(L.amountInWords(1250.5, "PKR"),
    "One Thousand Two Hundred Fifty Rupees and Fifty Paisa Only");
  assert.equal(L.amountInWords(2000000, "USD"), "Two Million Dollars Only");
  assert.equal(L.amountInWords(42.07, "USD"), "Forty Two Dollars and Seven Cents Only");
  assert.equal(L.amountInWords("junk", "PKR"), "");
});

test("validateDocument: a good document passes", () => {
  assert.deepEqual(L.validateDocument(validDoc()), { valid: true, errors: {} });
});

test("validateDocument: catches client, email, dates, currency, items, discount", () => {
  const d = validDoc();
  Object.assign(d, { clientName: " ", clientEmail: "nope", dueDate: "2026-11-01",
    currency: "GBP", discountValue: 150, items: [{ description: "", quantity: 0, rate: -1 }] });
  const v = L.validateDocument(d);
  assert.equal(v.valid, false);
  for (const k of ["clientName", "clientEmail", "dueDate", "currency", "discountValue",
                   "items.0.description", "items.0.quantity", "items.0.rate"])
    assert.ok(v.errors[k], `expected error for ${k}`);
});

test("validateDocument: foreign currency requires a positive manual rate", () => {
  const d = validDoc(); d.currency = "USD"; d.exchangeRate = 0;
  assert.ok(L.validateDocument(d).errors.exchangeRate);
  d.exchangeRate = 280;
  assert.equal(L.validateDocument(d).valid, true);
});

test("isValidDateString rejects impossible dates", () => {
  assert.equal(L.isValidDateString("2026-02-30"), false);
  assert.equal(L.isValidDateString("2026-12-24"), true);
  assert.equal(L.isValidDateString("24/12/2026"), false);
});

test("overdue: only sent invoices past due; paid/draft/quote are not overdue", () => {
  const d = validDoc();
  assert.equal(L.isOverdue(d, "2026-12-16"), true);
  assert.equal(L.effectiveStatus(d, "2026-12-16"), "overdue");
  assert.equal(L.isOverdue({ ...d, status: "paid" }, "2026-12-16"), false);
  assert.equal(L.isOverdue({ ...d, status: "draft" }, "2026-12-16"), false);
  assert.equal(L.isOverdue({ ...d, type: "quote" }, "2026-12-16"), false);
  assert.equal(L.isOverdue(d, "2026-12-15"), false); // due today is not overdue
});

test("nextNumber: sequential per type and year, ignores other years", () => {
  const docs = [{ number: "INV-2026-001" }, { number: "INV-2026-009" },
                { number: "INV-2025-050" }, { number: "QUO-2026-002" }];
  assert.equal(L.nextNumber("invoice", docs, 2026), "INV-2026-010");
  assert.equal(L.nextNumber("quote", docs, 2026), "QUO-2026-003");
  assert.equal(L.nextNumber("invoice", [], 2027), "INV-2027-001");
});

test("filterDocuments: query matches client/item/number; type+status filters", () => {
  const a = validDoc();
  const b = { ...validDoc(), number: "QUO-2026-001", type: "quote", status: "draft",
              clientName: "Beta", items: [{ description: "Logo design", quantity: 1, rate: 10 }] };
  assert.equal(L.filterDocuments([a, b], { query: "logo" }, "2026-12-10").length, 1);
  assert.equal(L.filterDocuments([a, b], { query: "ACME" }, "2026-12-10")[0], a);
  assert.equal(L.filterDocuments([a, b], { type: "quote" }, "2026-12-10")[0], b);
  assert.equal(L.filterDocuments([a, b], { status: "overdue" }, "2026-12-20")[0], a);
  assert.equal(L.filterDocuments([a, b], { query: "nothing-matches" }, "2026-12-10").length, 0);
});

test("summarize: counts and per-currency totals are never mixed", () => {
  const paid = { ...validDoc(), status: "paid" };                                   // Rs 50,000 paid
  const sentUSD = { ...validDoc(), number: "INV-2026-002", currency: "USD",
                    exchangeRate: 280, items: [{ description: "App", quantity: 1, rate: 200 }] };
  const quote = { ...validDoc(), number: "QUO-2026-001", type: "quote", status: "sent" };
  const s = L.summarize([paid, sentUSD, quote], "2026-12-10");
  assert.deepEqual(
    { total: s.total, invoices: s.invoices, quotes: s.quotes, paid: s.paid, overdue: s.overdue },
    { total: 3, invoices: 2, quotes: 1, paid: 1, overdue: 0 });
  assert.deepEqual(s.paidByCurrency, { PKR: 50000 });
  assert.deepEqual(s.outstandingByCurrency, { USD: 200 }); // quote excluded
});

test("parseImport: accepts array and {documents}, rejects junk with a reason", () => {
  assert.equal(L.parseImport(JSON.stringify([validDoc()])).length, 1);
  assert.equal(L.parseImport(JSON.stringify({ documents: [validDoc()] })).length, 1);
  assert.throws(() => L.parseImport("not json"), /not valid JSON/);
  assert.throws(() => L.parseImport("{}"), /documents/);
  assert.throws(() => L.parseImport(JSON.stringify([{ type: "invoice" }])), /Document 1/);
});
