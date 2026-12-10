import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildCycleReport,
  nextCycleTxsFromPreviousReport,
  partitionSpilloverToNextCycle,
  previousCycleStart,
  restoreDetachedSpill,
  sourceTxsForOpenCycle,
  spilloverIntoOpenCycle,
  withoutSpilloverForClosedStatement,
} from "../../core/spending/pace.js";
import type { SpendingReport, Transaction } from "../../core/types.js";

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

function provisionalReport(transactions: Transaction[], billing: string): SpendingReport {
  return {
    metadata: { billing_date: billing, provisional: true },
    total_spent: transactions.reduce((s, t) => s + t.charge_amount, 0),
    transaction_count: transactions.length,
    date_range: ["", ""],
    by_category: [],
    top_merchants: [],
    unknown_merchants: [],
    transactions,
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

test("closed statement view hides spill; open cycle still sees it from the full report", () => {
  const rows = [
    tx("2026-12-10", 'אי.וי. אדג\' בע"מ', 175, true),
    tx("2026-12-10", 'אי.וי. אדג\' בע"מ', 175, true),
    tx("2026-12-08", "סופר פארם ביג פולג", 74.1, false),
  ];
  const full = provisionalReport(rows, "2026-12-10");
  const closed = withoutSpilloverForClosedStatement(full, "2026-12-10");
  assert.equal(closed.transaction_count, 1);
  assert.equal(closed.total_spent, 74.1);

  const openTxs = sourceTxsForOpenCycle(
    "2026-12-10",
    [],
    nextCycleTxsFromPreviousReport(full, "2026-12-10"),
  );
  assert.equal(openTxs.length, 2);
  assert.equal(
    openTxs.reduce((s, t) => s + t.charge_amount, 0),
    350,
  );
});

test("restoreDetachedSpill puts metadata rows back so an empty marker cannot hide them", () => {
  const kept = [tx("2026-12-08", "סופר פארם ביג פולג", 74.1, false)];
  const spill = [
    tx("2026-12-10", 'אי.וי. אדג\' בע"מ', 175, true),
    tx("2026-12-10", 'אי.וי. אדג\' בע"מ', 175, true),
  ];
  const stripped: SpendingReport = {
    ...provisionalReport(kept, "2026-12-10"),
    metadata: {
      billing_date: "2026-12-10",
      provisional: true,
      next_cycle_transactions: spill,
    },
  };
  const restored = restoreDetachedSpill(stripped);
  assert.equal(restored.metadata.next_cycle_transactions, undefined);
  assert.equal(restored.transaction_count, 3);

  const emptyMarker: SpendingReport = {
    ...provisionalReport(kept, "2026-12-10"),
    metadata: {
      billing_date: "2026-12-10",
      provisional: true,
      next_cycle_transactions: [],
    },
  };
  // Empty marker must not block the filter fallback on remaining rows.
  assert.equal(nextCycleTxsFromPreviousReport(emptyMarker, "2026-12-10").length, 0);
  assert.equal(nextCycleTxsFromPreviousReport(restored, "2026-12-10").length, 2);
});

test("mid-cycle provisional keeps pending on the statement view", () => {
  const rows = [
    tx("2026-06-12", "Cafe", 40, true),
    tx("2026-06-11", "Shop", 90, false),
  ];
  const stillOpen = withoutSpilloverForClosedStatement(
    provisionalReport(rows, "2026-07-10"),
    "2026-06-13",
  );
  assert.equal(stillOpen.transaction_count, 2);
});

test("partition splits twins into spill without collapsing them", () => {
  const rows = [
    tx("2026-12-10", 'אי.וי. אדג\' בע"מ', 175, true),
    tx("2026-12-10", 'אי.וי. אדג\' בע"מ', 175, true),
    tx("2026-12-08", "סופר פארם ביג פולג", 74.1, false),
  ];
  const { kept, spill } = partitionSpilloverToNextCycle(rows, "2026-12-10");
  assert.equal(kept.length, 1);
  assert.equal(spill.length, 2);
});
