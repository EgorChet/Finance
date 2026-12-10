import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildCycleReport,
  previousCycleStart,
  sourceTxsForOpenCycle,
  spilloverIntoOpenCycle,
} from "../../core/spending/pace.js";
import type { Transaction } from "../../core/types.js";

function tx(date: string, merchant: string, amount: number, pending = false): Transaction {
  return {
    date,
    merchant_he: merchant,
    merchant_en: merchant,
    amount,
    charge_amount: amount,
    transaction_type_he: pending ? "עסקה בקליטה" : "רגילה",
    category_he: null,
    category_en: "Groceries",
    notes: pending ? "עסקה בקליטה" : null,
    merchant_known: true,
  };
}

test("previousCycleStart steps back one billing cycle", () => {
  assert.equal(previousCycleStart("2026-12-10", 10), "2026-11-10");
});

test("spillover keeps pending and anything already dated in the new cycle", () => {
  const prev = [
    tx("2026-12-03", "Super-Pharm", 74, true),
    tx("2026-12-07", "Cafe", 40, false),
    tx("2026-12-10", "Tiv Taam", 90, false),
    tx("2026-11-20", "Rent shop", 50, false),
  ];
  const spill = spilloverIntoOpenCycle(prev, "2026-12-10");
  assert.deepEqual(
    spill.map((t) => t.merchant_he),
    ["Super-Pharm", "Tiv Taam"],
  );
});

test("open cycle on the 10th counts previous partial's pending in the new budget", () => {
  const prevPartial = [
    tx("2026-12-03", "סופר פארם", 74.1, true),
    tx("2026-12-07", "טיב טעם", 120, true),
    tx("2026-11-15", "Bezeq", 160, false),
  ];
  const txs = sourceTxsForOpenCycle("2026-12-10", [], prevPartial);
  const report = buildCycleReport(txs, "2026-12-10", "2027-01-09", {
    includeFixed: false,
    today: new Date(2026, 11, 10),
  });
  assert.equal(report.transaction_count, 2);
  assert.equal(report.total_spent, 194.1);
  assert.ok(report.transactions.every((t) => /קליטה/.test(`${t.notes}${t.transaction_type_he}`)));
});

test("Cal 2553 10.12.26: two EV Edge ₪175 pending on the 10th both enter the new cycle", () => {
  // Real header: עסקאות בתהליך קליטה 350.00 ₪ — two identical pending rows, not one.
  const prevPartial = [
    tx("2026-12-10", 'אי.וי. אדג\' בע"מ', 175, true),
    tx("2026-12-10", 'אי.וי. אדג\' בע"מ', 175, true),
    tx("2026-12-08", "סופר פארם ביג פולג", 74.1, false),
  ];
  const txs = sourceTxsForOpenCycle("2026-12-10", [], prevPartial);
  assert.equal(txs.length, 2);
  const report = buildCycleReport(txs, "2026-12-10", "2027-01-09", {
    includeFixed: false,
    today: new Date(2026, 11, 10),
  });
  assert.equal(report.transaction_count, 2);
  assert.equal(report.total_spent, 350);
});
