import assert from "node:assert/strict";
import { test } from "node:test";
import { extraChargeTransaction, type ExtraCharge } from "../../core/spending/extraCharges.js";
import {
  autoInTrip,
  inTrip,
  normalizeTrip,
  setTripMembership,
  sortTrips,
  tripBreakdown,
  tripSummary,
  tripTransactions,
  tripTxKey,
  tripsByDistance,
  tripsWithTransaction,
  upsertTrip,
  type Trip,
} from "../../core/spending/trips.js";
import { withOpenCycleExtraCharges } from "../../core/spending/pace.js";
import type { MonthItem, Transaction } from "../src/types.js";

// Made-up shops, dates and amounts: this repo is public.
function tx(date: string, merchant: string, ils: number, over: Partial<Transaction> = {}): Transaction {
  return {
    date,
    merchant_he: merchant,
    merchant_en: merchant,
    amount: ils,
    charge_amount: ils,
    transaction_type_he: "רגילה",
    category_he: null,
    category_en: "Groceries",
    notes: null,
    merchant_known: true,
    ...over,
  };
}

function extra(over: Partial<ExtraCharge> = {}): ExtraCharge {
  return {
    id: "XC|2026-03-14|TRAIN CO|10|EUR|1",
    card: "XC",
    date: "2026-03-14",
    merchant: "TRAIN CO",
    name_en: "Train Co",
    amount: 10,
    currency: "EUR",
    charge_ils: 40,
    status: "pending",
    category_en: "Tourism",
    ...over,
  };
}

const trip: Trip = { id: "trip-a", name: "Somewhere 2026", start: "2026-03-12", end: "2026-03-16", include: [], exclude: [] };

test("trip takes second-card, Tourism and foreign charges inside its dates", () => {
  const second = extraChargeTransaction(extra());
  const museum = tx("2026-03-13", "MUSEUM", 80, { category_en: "Tourism" });
  const cafe = tx("2026-03-13", "CAFE ABROAD", 30, { category_en: "Eating out", amount: 8, original_currency: "EUR" });
  const homeShop = tx("2026-03-13", "SUPERMARKET", 200);
  const before = tx("2026-03-01", "MUSEUM", 50, { category_en: "Tourism" });
  const after = tx("2026-03-17", "CAFE ABROAD", 30, { amount: 8, original_currency: "EUR" });
  assert.equal(autoInTrip(second, trip), true);
  assert.equal(autoInTrip(museum, trip), true);
  assert.equal(autoInTrip(cafe, trip), true);
  assert.equal(autoInTrip(homeShop, trip), false);
  assert.equal(autoInTrip(before, trip), false);
  assert.equal(autoInTrip(after, trip), false);
  // First and last day count.
  assert.equal(autoInTrip(tx("2026-03-12", "M", 1, { category_en: "Tourism" }), trip), true);
  assert.equal(autoInTrip(tx("2026-03-16", "M", 1, { category_en: "Tourism" }), trip), true);
});

test("subscriptions and configured bills in a foreign currency stay out", () => {
  const sub = tx("2026-03-14", "AI TOOL", 75, { category_en: "Subscriptions", amount: 20, original_currency: "USD" });
  const phone = tx("2026-03-14", "PHONE CO", 40, { category_en: "Mobile phone", amount: 11, original_currency: "USD" });
  const bill = tx("2026-03-14", "RENT", 100, { category_en: "Tourism", notes: "fixed_charge:rent" });
  assert.equal(autoInTrip(sub, trip), false);
  assert.equal(autoInTrip(phone, trip), false);
  assert.equal(autoInTrip(bill, trip), false);
});

test("a changed category decides", () => {
  const groceriesAbroad = tx("2026-03-14", "SHOP", 50, { category_en: "Tourism", category_override: "Tourism" });
  assert.equal(autoInTrip(groceriesAbroad, trip), true);
});

test("hand edits: add a flight paid weeks before, take a charge out", () => {
  const flight = tx("2026-02-01", "AIRLINE", 900, { category_en: "Tourism" });
  const museum = tx("2026-03-13", "MUSEUM", 80, { category_en: "Tourism" });
  let t = setTripMembership(trip, flight, true);
  assert.deepEqual(t.include, [tripTxKey(flight)]);
  assert.equal(inTrip(flight, t), true);
  t = setTripMembership(t, museum, false);
  assert.deepEqual(t.exclude, [tripTxKey(museum)]);
  assert.equal(inTrip(museum, t), false);
  // Back again: no leftover keys.
  t = setTripMembership(setTripMembership(t, flight, false), museum, true);
  assert.deepEqual(t.include, []);
  assert.deepEqual(t.exclude, []);
});

test("a second-card charge keeps its hand edit when it posts with a new amount", () => {
  const pending = extraChargeTransaction(extra());
  const posted = extraChargeTransaction(extra({ status: "posted", charge_ils: 41.37 }));
  const t = setTripMembership(trip, pending, false);
  assert.equal(tripTxKey(pending), tripTxKey(posted));
  assert.equal(inTrip(posted, t), false);
});

test("summary: total after splits, pending count", () => {
  const list = [
    extraChargeTransaction(extra()),
    extraChargeTransaction(extra({ id: "XC|2026-03-14|TRAIN CO|10|EUR|2" })),
    tx("2026-03-13", "HOTEL", 600, { category_en: "Tourism", charge_estimated: false }),
    tx("2026-03-13", "DINNER", 200, { category_en: "Eating out", amount: 50, original_currency: "EUR", effective_amount: 100, reimbursement: 100 }),
    tx("2026-03-13", "SUPERMARKET", 300),
  ];
  const s = tripSummary(trip, list);
  assert.equal(s.count, 4);
  assert.equal(s.total, 40 + 40 + 600 + 100);
  assert.equal(s.pending, 2);
  assert.deepEqual(
    tripBreakdown(tripTransactions(trip, list)).map((c) => [c.category, c.total, c.count]),
    [
      ["Tourism", 680, 3],
      ["Eating out", 100, 1],
    ],
  );
  assert.deepEqual(
    tripTransactions(trip, list).map((t) => t.merchant_he),
    ["XC · TRAIN CO", "XC · TRAIN CO", "HOTEL", "DINNER"],
  );
});

test("breakdown: travel groups stand beside the other categories, and every charge is in one row", () => {
  const travel = (merchant: string, ils: number, subcategory_en?: string) => tx("2026-03-13", merchant, ils, { category_en: "Tourism", subcategory_en });
  const list = [
    travel("CAFE 1", 10, "Coffee"),
    travel("CAFE 2", 15.5, "Coffee"),
    travel("DINNER", 200, "Restaurant"),
    travel("SNACK", 20, "Food"),
    travel("TRAIN", 90, "Trains"),
    travel("HOTEL", 150, "Accommodation"),
    travel("NOT SORTED", 999),
    tx("2026-03-13", "PARKING", 30, { category_en: "Transport", original_currency: "EUR" }),
    tx("2026-03-13", "SOUVENIR", 40, { category_en: "Home & Furniture", original_currency: "EUR" }),
  ];
  const rows = tripBreakdown(list);
  assert.deepEqual(
    rows.map((r) => [r.key, r.total, r.count, r.kinds.map((k) => [k.kind, k.total, k.count])]),
    [
      ["travel:Food", 245.5, 4, [["Restaurant", 200, 1], ["Coffee", 25.5, 2], ["Food", 20, 1]]],
      ["travel:Accommodation", 150, 1, []],
      ["travel:Transport", 120, 2, [["Trains", 90, 1], ["Transport", 30, 1]]],
      ["category:Home & Living", 40, 1, []],
      // Not sorted yet: last, however big.
      ["category:Tourism", 999, 1, []],
    ],
  );
  assert.equal(rows.flatMap((r) => r.transactions).length, list.length);
  assert.equal(new Set(rows.flatMap((r) => r.transactions)).size, list.length);
  for (const row of rows) {
    if (row.kinds.length) assert.equal(row.kinds.flatMap((k) => k.transactions).length, row.count);
  }
});

test("breakdown: one kind only needs no second level, and Tourism without subcategories is one row", () => {
  const trains = [1, 2].map((n) => tx("2026-03-13", `TRAIN ${n}`, 50, { category_en: "Tourism", subcategory_en: "Trains" }));
  assert.deepEqual(tripBreakdown(trains).map((r) => [r.key, r.kinds.length]), [["travel:Transport", 0]]);
  const plain = [tx("2026-03-13", "A", 5, { category_en: "Eating out" }), tx("2026-03-13", "B", 9, { category_en: "Tourism" })];
  assert.deepEqual(tripBreakdown(plain).map((r) => r.key), ["category:Tourism", "category:Eating out"]);
  assert.deepEqual(tripBreakdown([]), []);
});

test("a charge can sit in two overlapping trips", () => {
  const other: Trip = { ...trip, id: "trip-b", name: "Side trip", start: "2026-03-14", end: "2026-03-15" };
  const second = extraChargeTransaction(extra());
  assert.deepEqual(tripsWithTransaction(second, [trip, other]).map((t) => t.id), ["trip-a", "trip-b"]);
});

test("the trip closest to a charge's day comes first", () => {
  const spring: Trip = { ...trip, id: "spring", start: "2026-04-10", end: "2026-04-15" };
  const summer: Trip = { ...trip, id: "summer", start: "2026-07-01", end: "2026-07-10" };
  const order = (day: string) => tripsByDistance([trip, spring, summer], day).map((t) => t.id);
  assert.deepEqual(order("2026-04-12"), ["spring", "trip-a", "summer"]);
  // A flight bought in March's last days is nearer to the April trip than to the one just over.
  assert.deepEqual(order("2026-03-30"), ["spring", "trip-a", "summer"]);
  assert.deepEqual(order("2026-06-20"), ["summer", "spring", "trip-a"]);
  // Inside two trips at once: the later one, as in the list.
  assert.deepEqual(tripsByDistance([trip, { ...trip, id: "side", start: "2026-03-14" }], "2026-03-15").map((t) => t.id), ["side", "trip-a"]);
});

test("normalizeTrip checks what is stored", () => {
  assert.equal(typeof normalizeTrip(null), "string");
  assert.equal(typeof normalizeTrip({ ...trip, id: "bad id!" }), "string");
  assert.equal(typeof normalizeTrip({ ...trip, name: " " }), "string");
  assert.equal(typeof normalizeTrip({ ...trip, start: "2026-3-1" }), "string");
  assert.equal(typeof normalizeTrip({ ...trip, end: "2026-03-01" }), "string");
  assert.equal(typeof normalizeTrip({ ...trip, include: "x" }), "string");
  const ok = normalizeTrip({ ...trip, name: "  Somewhere 2026 ", include: ["a", "a", "b"], exclude: undefined });
  assert.notEqual(typeof ok, "string");
  assert.deepEqual(ok, { ...trip, include: ["a", "b"], exclude: [] });
});

test("upsertTrip keeps created_at, newest trip first", () => {
  const older: Trip = { ...trip, id: "trip-old", name: "Older", start: "2023-05-01", end: "2023-05-10" };
  let list = upsertTrip([], older, "2026-01-01T00:00:00Z");
  list = upsertTrip(list, trip, "2026-02-01T00:00:00Z");
  assert.deepEqual(list.map((t) => t.id), ["trip-a", "trip-old"]);
  list = upsertTrip(list, { ...trip, name: "Renamed" }, "2026-03-01T00:00:00Z");
  const saved = list.find((t) => t.id === "trip-a")!;
  assert.equal(saved.name, "Renamed");
  assert.equal(saved.created_at, "2026-02-01T00:00:00Z");
  assert.equal(saved.updated_at, "2026-03-01T00:00:00Z");
  assert.deepEqual(sortTrips([older, trip]).map((t) => t.id), ["trip-a", "trip-old"]);
});

test("whole history gets the open cycle's second-card charges only when it has no partial", () => {
  const charges = [extra({ date: "2026-03-14" }), extra({ id: "XC|2026-02-20|SHOP|5|EUR|1", date: "2026-02-20", merchant: "SHOP" })];
  const history = [tx("2026-02-25", "SUPERMARKET", 100)];
  const noPartial: MonthItem[] = [];
  const merged = withOpenCycleExtraCharges(history, charges, noPartial, "2026-03-10", 10);
  // Only the open cycle's charge: older ones come with their statements from the server.
  assert.deepEqual(merged.map((t) => t.date), ["2026-03-14", "2026-02-25"]);
  const withPartial = [{ key: "2026-04-10", label: "Apr", billing_date: "2026-04-10", partial: true } as MonthItem];
  assert.equal(withOpenCycleExtraCharges(history, charges, withPartial, "2026-03-10", 10), history);
  assert.equal(withOpenCycleExtraCharges(history, [], noPartial, "2026-03-10", 10), history);
});
