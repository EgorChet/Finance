# Totoshka: guessing merchant labels for Review

The finance app never calls a paid AI API itself. Totoshka (the Telegram assistant) does the
thinking and hands its answers to the app, which shows them in **Review** as *Totoshka's guess*
and pre-fills the English name and category. Egor still confirms each one with one tap.

All calls use the existing assistant access: header `X-Assistant-Key: <ASSISTANT_KEY>` against
`<API_URL>/api/...` (the same base URL and key Totoshka already uses for uploads).

## 1. Get merchants to guess

```
GET /api/review/to-guess?limit=20
```

Returns merchants waiting in Review that have no guess yet:

```json
{
  "categories": ["Bank fees", "BIT", "Clothes", "Coffee", "Eating out", "..."],
  "merchants": [
    {
      "merchant_he": "מספרה חדשה",
      "bank_category_he": "טיפוח ויופי",
      "bank_category": "Beauty & Personal Care",
      "example": { "date": "2026-06-12", "amount": 180 },
      "charges": 2,
      "history": [{ "date": "2026-06-12", "amount": 180 }, { "date": "2026-05-15", "amount": 180 }],
      "same_day": [{ "merchant": "Arcaffe", "category": "Coffee", "amount": 41.28 }]
    }
  ]
}
```

An empty `merchants` list means there is nothing to do.

## 2. Send the guesses back

```
POST /api/review/suggestions
Content-Type: application/json

{
  "suggestions": [
    {
      "merchant_he": "מספרה חדשה",
      "english_name": "New Barbershop",
      "category": "Beauty & Personal Care",
      "confidence": "high",
      "reason": "\"מספרה חדשה\" means \"new barbershop\"; ₪180 every few weeks fits a haircut."
    }
  ]
}
```

Rules the API enforces:

- `merchant_he` exactly as received.
- `category` must be one of `categories` from step 1 (anything else is skipped and reported back).
- `english_name` up to 80 characters; `reason` one short sentence (cut at 300 characters).
- `confidence`: `low`, `medium` or `high`. Use `low` when the name is ambiguous; the app then
  fills in the name but leaves the category for Egor to pick.

The response says how many were saved and why any were skipped:
`{ "saved": 1, "skipped": [] }`. Sending a merchant again replaces its earlier guess.

## Instructions to give Totoshka

> When Egor asks you to "guess my new merchants" (and once a day on your own), call
> `GET /api/review/to-guess`. For each merchant, work out what the business is from the Hebrew
> name, the bank's category, the amounts and the other places paid that day. Reply in English:
> a short English name an English speaker would recognise (known Israeli chains by their usual
> English name), the best category from the list you were given, your confidence, and one
> sentence saying what the Hebrew means and why you chose that category. Send them all in one
> `POST /api/review/suggestions`. Then tell Egor in Telegram how many you guessed and that they're
> waiting in Review.

## Other routes Totoshka may use

| Route | What for |
|---|---|
| `POST /api/review/hints` `{ transaction: { merchant_he, date, charge_amount } }` | Same hints the app shows for one merchant |
| `POST /api/review/confirm` | Save a label directly, if Egor tells Totoshka what a merchant is |
| `POST /api/adjustments/category` `{ transaction: { date, merchant_he, charge_amount }, category }` | Set the category of one charge, e.g. a BIT transfer Egor explains in chat |
| `GET/POST /api/extra-charges` | Charges from a second card, see below |
| `GET/POST /api/charge-notes` | Egor's notes on single charges, see below |

## Charges from a second card (no statement import)

Some cards have no statement file the app can import. Their charges are sent one by one and kept
in their own store, apart from the Leumi statements: an upload, a Drive sync or a reprocess never
touches them. They are merged into the month and the open cycle by purchase date.

```
GET  /api/extra-charges
POST /api/extra-charges          { "charges": [ ... ] }   add or update by id
POST /api/extra-charges/remove   { "ids": [ "..." ] }
```

One charge:

```json
{
  "id": "XC|2026-03-14|TRAIN CO|10|EUR|1",
  "card": "XC",
  "date": "2026-03-14",
  "merchant": "TRAIN CO",
  "name_en": "Train Co",
  "amount": 10,
  "currency": "EUR",
  "charge_ils": 40.12,
  "status": "pending",
  "category_en": "Tourism",
  "subcategory_en": "Trains"
}
```

- **id** is stable: `card|date|merchant as the bank shows it|amount|currency|n`, where `n` counts
  identical charges on the same day (two tickets of the same price are `…|1` and `…|2`). Sending
  the same id again updates that charge; the answer says how many were `added`, `updated`, `unchanged`.
- **An update may hold only the id and what changes**: fields left out keep their stored values, e.g.
  `{ "id": "XC|2026-03-14|TRAIN CO|10|EUR|1", "subcategory_en": "Trains" }`. A new id needs all fields.
  If any charge of a request is not valid, nothing of it is saved and the answer (400) says why.
- **subcategory_en** (optional, only with `category_en: "Tourism"`) is one of the values below; anything
  else is refused. Use the group when the kind is not known. `""` removes it.

  | Group | Kinds |
  | --- | --- |
  | `Accommodation` | |
  | `Transport` | `Flights`, `Trains`, `City transport`, `Scooters` |
  | `Food` | `Coffee`, `Fast food`, `Aperitivo`, `Restaurant`, `Groceries` |
  | `Shopping` | |
  | `Connectivity` | |
  | `Entertainment` (also sights) | |
  | `Other` | |
- **Pending** charges have `status: "pending"` and the bank's ILS estimate in `charge_ils` (the app
  shows them with "~"). When the bank posts one, send the **same id** with `status: "posted"` and
  the posted ILS amount. Match a posted row to its pending charge by shop, date (±3 days) and amount.
- **Cash**: `card: "CASH"`, `status: "posted"`, and the same fields as any other charge. Enter either the
  cash withdrawal or the purchases paid from it, never both: the money would be counted twice.
- `name_en` is shown as sent, without the card, with the icon of the subcategory. The row is tinted (blue
  for a card, green for cash) and says in small print what it was paid with. `card` is any label of up to
  20 characters. `merchant_he` keeps it in front ("XC · TRAIN CO", "CASH · CAFE"). The old `logo` field is not used any more: leave it out.
- If a statement ever lists the same purchase (same shop word, within a day, same ILS amount or
  same foreign amount), the statement row wins and the extra copy is not counted.

## Notes on charges

A note is a short text on one charge, shown under it in the app and found by its search. Any charge can
have one, from a Leumi statement or from a second card. Notes change no amount, and an upload or a Drive
sync never removes them. A pending charge keeps its note when it posts with the same date, name and amount.

```
GET  /api/charge-notes      { "entries": [ { "key", "text", "updated_at" } ], "total": 1 }
POST /api/charge-notes      { "transaction": { "date", "merchant_he", "amount" }, "text": "..." }
```

A note belongs to the charge with the same date, `merchant_he` and `amount`. Take all three from the API,
never from memory or a chat message:

- **Leumi charge**: from `transactions` in `GET /api/report?month=<key>` (keys: `GET /api/months`), as they
  are. `amount` is the amount in the purchase currency, **not** `charge_amount` (shekels).
  `{ "date": "2026-03-14", "merchant_he": "קפה לדוגמה", "amount": 18 }`
- **Second-card charge**: from `GET /api/extra-charges`. `merchant_he` is the card, a space, a middle dot
  (`·`, U+00B7), a space and the charge's `merchant` (not `name_en`).
  `{ "date": "2026-03-14", "merchant_he": "XC · TRAIN CO", "amount": 10 }`

Rules:

- **The API does not check that the charge exists**: a note with a wrong name or amount is saved but shows
  nowhere. Remove it the same way it was added, with empty text.
- **Add or change**: POST the text. It **replaces** the whole note, so read the existing one first and send
  the combined text when Egor wants to add to it.
- **Remove**: POST with `"text": ""`. A request without `text` is refused (400).
- The text is one line of at most 200 characters; line breaks become spaces and the rest is cut. The answer
  `{ "ok", "key", "text" }` holds what was saved.
- Instead of `transaction`, a `key` from `entries` can be sent: `date|merchant_he|amount` with two decimals,
  e.g. `2026-03-14|XC · TRAIN CO|10.00`.
- Identical charges (same day, shop and amount) share one note.

## Waking the analyzer before an upload

The analyzer runs on Render's free tier and sleeps after ~15 minutes without traffic. Render
often does **not** wake it for server-to-server requests, so `GET /api/ingest/wake` (the API
pinging the analyzer) can fail for minutes even though the analyzer is healthy. The web app
avoids this by waking it from the browser; Totoshka should do the same:

1. `GET https://finance-analyzer-jsoq.onrender.com/health` directly (no key needed). Retry every
   10 seconds for up to 3 minutes until it returns `200 {"status":"ok"}`. A cold start usually
   takes 20–60 seconds.
2. Then start the upload (`POST /api/ingest`). The analyzer stays awake for ~15 minutes after the last request.

Do this before **every** upload. The API also tries to wake the
analyzer itself, but on the free tier that alone is not reliable.

Only if step 1 never succeeds is the analyzer actually down; then it needs a Restart or Manual
Deploy in the Render dashboard.
