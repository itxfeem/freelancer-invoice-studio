# Testing

## How to run

```bash
npm test
# equivalent: node --test "tests/*.test.js"
```

Zero dependencies — Node's built-in test runner only. Requires Node 18+ (developed and verified on Node v24.22.1).

## What is covered (`tests/logic.test.js`, 15 tests)

All tests target the pure logic in `js/logic.js` (no DOM/storage):

- **Totals** — subtotal, percentage discount, tax applied to the discounted amount; fixed discount clamped to the subtotal so totals never go negative; empty/junk input safety; cent rounding.
- **Manual exchange conversion** — PKR ↔ foreign both ways; zero/negative rate returns `null`.
- **Money formatting** — Rs/$/€ symbols, thousands grouping, negatives, unknown-currency fallback.
- **Amount in words** — zero, singular unit, hundreds, thousands, millions, minor units (Paisa/Cents).
- **Validation** — a valid document passes; missing client, bad email, due-before-issue, unsupported currency, >100% discount, and broken items are each reported; foreign currency requires a positive manual rate.
- **Dates** — impossible dates (`2026-02-30`) rejected.
- **Overdue rules** — only sent invoices past due; paid/draft/quote/due-today are not overdue.
- **Numbering** — sequential per type and year, other years ignored.
- **Search/filter** — query matches client, item and number (case-insensitive); type and effective-status filters.
- **Summary** — counts, and outstanding/paid totals kept per currency (never mixed); quotes excluded from outstanding.
- **Import parsing** — accepts a bare array and `{documents: [...]}`; rejects non-JSON, wrong shape, and invalid documents with a readable reason naming the document.

## Latest actual run

Date: 2026-12-24 · Node v24.22.1 · `npm test`

```
ℹ tests 15
ℹ pass 15
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ duration_ms 171.671005
```

All 15 tests passed. (An earlier invocation as `node --test tests/` failed with `MODULE_NOT_FOUND` on this Node version because a bare directory is treated as a module path; the documented glob form above is the correct command and is what `npm test` runs.)

## Additional checks performed

- `node --check js/app.js && node --check js/logic.js` — syntax OK.
- Cross-checked every element id referenced from `js/app.js` (53 ids) against `index.html` (56 ids): no missing ids; stylesheet and both scripts are linked with relative paths.
- Confirmed no external resources are loaded: the only `https://` reference in `index.html` is the author's GitHub profile link in the footer — no CDNs, fonts, or APIs.

## Not covered

- Browser UI behaviour (form interaction, print layout, `localStorage` persistence) has no automated tests; it was verified by code review and the id cross-check above. Manual check: open `index.html`, load sample data, save, reload, print-preview.
