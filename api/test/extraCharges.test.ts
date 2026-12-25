import assert from "node:assert/strict";
import { test } from "node:test";
import {
  extraChargeTransaction,
  mergeExtraCharges,
  normalizeExtraCharge,
  upsertExtraCharges,
  type ExtraCharge,
} from "../../core/spending/extraCharges.js";
import { buildCycleReport, sourceTxsForOpenCycle } from "../../core/spending/pace.js";
import type { SpendingReport, Transaction } from "../src/types.js";
import { statementPurchaseWindow, withExtraCharges } from "../src/services/extraChargesReport.js";

// Made-up shops and amounts: this repo is public.
function charge(over: Partial<ExtraCharge> = {}): ExtraCharge {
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

function stmt(date: string, merchant: string, ils: number, over: Partial<Transaction> = {}): Transaction {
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

function report(transactions: Transaction[], billing: string, provisional = false): SpendingReport {
  return {
    metadata: { billing_date: billing, provisional },
    total_spent: transactions.reduce((s, t) => s + t.charge_amount, 0),
    transaction_count: transactions.length,
    date_range: ["", ""],
    by_category: [],
    top_merchants: [],
    unknown_merchants: [],
    transactions,
  };
}

test("extra charge row: card tag in the name, card first in merchant_he, pending is estimated", () => {
  const tx = extraChargeTransaction(charge({ logo: "some-logo" }));
  assert.equal(tx.display_name, "Train Co (XC)");
  assert.equal(tx.merchant_en, "Train Co (XC)");
  assert.ok(tx.merchant_he.startsWith("XC · "));
  assert.equal(tx.charge_amount, 40);
  assert.equal(tx.original_currency, "EUR");
  assert.equal(tx.charge_estimated, true);
  assert.equal(tx.category_en, "Tourism");
  assert.equal(tx.logo_key, "some-logo");
  assert.equal(extraChargeTransaction(charge({ status: "posted" })).charge_estimated, false);
  assert.equal(extraChargeTransaction(charge({ currency: "ILS" })).original_currency, null);
});

test("two real charges with the same shop, day and amount both count; sending one again does not", () => {
  const a = charge();
  const b = charge({ id: "XC|2026-03-14|TRAIN CO|10|EUR|2" });
  const merged = mergeExtraCharges([stmt("2026-03-12", "SHOP", 50)], [a, b], "2026-03-10");
  assert.equal(merged.length, 3);
  const again = mergeExtraCharges(merged, [a, b], "2026-03-10");
  assert.equal(again.length, 3);
});

test("a statement row for the same purchase hides the extra copy (no double count)", () => {
  const c = charge({ status: "posted", charge_ils: 41.2 });
  const sameIls = mergeExtraCharges([stmt("2026-03-15", "TRAIN CO ROMA", 41.2)], [c], "2026-03-10");
  assert.equal(sameIls.length, 1);
  const sameEur = mergeExtraCharges(
    [stmt("2026-03-14", "TRAIN CO", 39.5, { amount: 10, original_currency: "EUR" })],
    [c],
    "2026-03-10",
  );
  assert.equal(sameEur.length, 1);
  // Another shop with the same amount is a different purchase.
  const other = mergeExtraCharges([stmt("2026-03-14", "BAKERY", 41.2)], [c], "2026-03-10");
  assert.equal(other.length, 2);
});

test("date window: only charges inside the range are added", () => {
  const early = charge({ id: "e", date: "2026-03-09" });
  const late = charge({ id: "l", date: "2026-04-10" });
  const inside = charge({ id: "i", date: "2026-03-20" });
  const merged = mergeExtraCharges<Transaction>([], [early, late, inside], "2026-03-10", "2026-04-09");
  assert.deepEqual(merged.map((t) => t.notes), ["extra_charge:i"]);
});

test("statement purchase window follows the 10th-to-9th cycle", () => {
  assert.deepEqual(statementPurchaseWindow("2026-04-10"), { start: "2026-03-10", end: "2026-04-09" });
  assert.deepEqual(statementPurchaseWindow("2027-01-10"), { start: "2026-12-10", end: "2027-01-09" });
});

test("a statement keeps its own rows and gets this cycle's extra charges; re-finalizing never doubles them", () => {
  const rows = [stmt("2026-03-12", "SHOP", 50), stmt("2026-03-20", "CAFE", 20)];
  const charges = [charge(), charge({ id: "other-cycle", date: "2026-04-12" })];
  const once = withExtraCharges(report(rows, "2026-04-10"), charges);
  assert.equal(once.transactions.length, 3);
  assert.equal(once.total_spent, 110);
  const twice = withExtraCharges(once, charges);
  assert.equal(twice.transactions.length, 3);
  assert.equal(twice.total_spent, 110);
});

test("a new statement upload keeps the extra charges; a removed charge disappears", () => {
  const charges = [charge()];
  const before = withExtraCharges(report([stmt("2026-03-12", "SHOP", 50)], "2026-04-10", true), charges);
  assert.equal(before.transactions.length, 2);
  // Re-upload: the bank file has new rows only; the extra rows come back from their own store.
  const reupload = withExtraCharges(
    report([stmt("2026-03-12", "SHOP", 50), stmt("2026-03-21", "PHARM", 30)], "2026-04-10", true),
    charges,
  );
  assert.equal(reupload.transactions.length, 3);
  assert.equal(reupload.total_spent, 120);
  // Charge removed from the store: the stored copy is dropped on the next finalize.
  const removed = withExtraCharges(before, []);
  assert.equal(removed.transactions.length, 1);
  assert.equal(removed.total_spent, 50);
});

test("pending then posted: the same id updates the amount, the cycle counts it once", () => {
  const pending = charge();
  const first = upsertExtraCharges([], [pending], "2026-03-14T10:00:00Z");
  assert.equal(first.added, 1);
  const posted = charge({ status: "posted", charge_ils: 42.37 });
  const second = upsertExtraCharges(first.charges, [posted], "2026-03-16T10:00:00Z");
  assert.equal(second.updated, 1);
  assert.equal(second.charges.length, 1);
  assert.equal(second.charges[0].charge_ils, 42.37);
  assert.equal(second.charges[0].added_at, "2026-03-14T10:00:00Z");
  const third = upsertExtraCharges(second.charges, [posted], "2026-03-17T10:00:00Z");
  assert.equal(third.unchanged, 1);
  assert.equal(third.charges[0].updated_at, "2026-03-16T10:00:00Z");
});

test("open cycle without a partial statement still counts the extra charges", () => {
  const charges = [charge(), charge({ id: "b", date: "2026-03-15", merchant: "MUSEUM", name_en: "Museum", charge_ils: 60 })];
  const txs = sourceTxsForOpenCycle("2026-03-10", [], [], charges);
  assert.equal(txs.length, 2);
  const cycle = buildCycleReport(txs, "2026-03-10", "2026-04-09", { today: new Date(2026, 2, 20) });
  assert.equal(cycle.total_spent, 100);
});

test("open cycle with a partial that already holds the extra rows does not add them again", () => {
  const charges = [charge()];
  const partial = withExtraCharges(report([stmt("2026-03-12", "SHOP", 50)], "2026-04-10", true), charges);
  const txs = sourceTxsForOpenCycle("2026-03-10", partial.transactions, [], charges);
  assert.equal(txs.length, 2);
  // Excluded on the server (gone from the partial): the open cycle does not bring it back.
  const excluded = partial.transactions.filter((t) => !t.notes?.startsWith("extra_charge:"));
  assert.equal(sourceTxsForOpenCycle("2026-03-10", excluded, [], charges).length, 1);
});

test("input checks", () => {
  assert.equal(typeof normalizeExtraCharge({ ...charge(), date: "14.03.26" }), "string");
  assert.equal(typeof normalizeExtraCharge({ ...charge(), status: "maybe" }), "string");
  assert.equal(typeof normalizeExtraCharge({ ...charge(), logo: "../x" }), "string");
  const ok = normalizeExtraCharge({ ...charge(), currency: "eur", amount: "10.004" });
  assert.ok(typeof ok !== "string");
  assert.equal((ok as ExtraCharge).currency, "EUR");
  assert.equal((ok as ExtraCharge).amount, 10);
});
