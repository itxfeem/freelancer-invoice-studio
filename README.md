# 🧾 Freelancer Invoice & Quote Studio

A small, **fully offline** invoice and quote maker for freelancers — built with vanilla HTML, CSS and JavaScript. No frameworks, no CDNs, no API keys, no sign-up. Open `index.html` and start billing.

Made by [Faheem (@itxfeem)](https://github.com/itxfeem), a freelancer in Lahore, Pakistan — so it speaks PKR first, and understands how clients here actually pay.

## Features

- **Invoices & quotes** — separate numbering (`INV-2026-001`, `QUO-2026-001`, auto-incremented), issue date, due date / quote validity date.
- **Clients & line items** — unlimited items with quantity × rate, live amounts.
- **Three currencies** — PKR (Rs), USD ($), EUR (€) with a **manual exchange rate** you type in (e.g. `1 USD = 280 PKR`). The PKR equivalent is shown on screen and on the printed document. No live-rate API — the rate on the invoice is the rate you agreed with the client.
- **Discount & tax** — percentage or fixed discount, tax % applied to the discounted amount (order of operations is documented and unit-tested).
- **Amount in words** — English, e.g. *“One Thousand Two Hundred Fifty Rupees and Fifty Paisa Only”*.
- **Payment methods** — bank transfer (bank / title / IBAN), **JazzCash** and **Easypaisa** blocks with editable placeholders; toggle each on/off per document. Your “From” details and payment info are remembered for the next document.
- **Status tracking** — draft, sent, paid, accepted, declined, cancelled, plus automatic **overdue** detection for sent invoices past their due date.
- **History in your browser** — everything is stored in `localStorage`; search by client/number/item, filter by type and status, duplicate, mark paid, delete.
- **Dashboard totals** — outstanding and collected amounts, kept **per currency** (PKR and USD are never added together without a rate).
- **Print / PDF-ready** — a clean A4 sheet with status stamp; use *Print / Save PDF* and your browser’s “Save as PDF”.
- **Export / import JSON** — back up or move your history; imports are validated document-by-document and never silently overwrite existing records.
- **Sample data** — one click loads three fictional examples (PKR paid invoice, USD invoice, quote with discount + tax) to explore safely.
- **Validation** — required client, sane emails/dates, positive quantities, discount caps, and a required manual rate for foreign currency, with readable error messages.

## Run it

No build step, no install:

```bash
git clone https://github.com/itxfeem/freelancer-invoice-studio.git
cd freelancer-invoice-studio
# then just open index.html in any modern browser
```

Or serve it locally if you prefer:

```bash
npx serve .        # or: python3 -m http.server
```

It also works from `file://` and can be hosted as-is on GitHub Pages.

## Tests

The money/validation logic (`js/logic.js`) is pure — no DOM, no storage — and covered by Node’s built-in test runner (zero dependencies):

```bash
npm test           # = node --test "tests/*.test.js"
```

See [TESTING.md](TESTING.md) for what is covered and the latest actual results.

## Project structure

```
index.html        Page: history, editor, live preview
css/styles.css    App styling + print stylesheet (only the sheet prints)
js/logic.js       Pure logic: totals, conversion, words, validation, search, summary
js/app.js         DOM layer: form, rendering, localStorage, export/import
tests/            Node tests for logic.js
```

## Privacy & safety notes

- All data stays in your browser’s `localStorage`. Nothing is sent anywhere.
- Payment fields ship with **placeholders only** (`03XX-XXXXXXX`, `PK00 XXXX …`). Type your real details into the app — they are stored locally, never in this repo. Don’t commit real account numbers to a public repository.
- Export JSON regularly if the history matters to you; clearing browser data clears `localStorage`.

## Roadmap

- [ ] Recurring invoices & payment reminders (still offline-first)
- [ ] Client address book with autocomplete
- [ ] Custom logo upload (stored locally as a data URL)
- [ ] Partial payments / amount-paid tracking
- [ ] Urdu amount-in-words option
- [ ] Optional PWA install + offline cache manifest

## License

[MIT](LICENSE) © Faheem
