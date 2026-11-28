import assert from "node:assert/strict";
import { test } from "node:test";
import { checkPendingCharges } from "../../core/spending/pendingChecks.js";
import type { Transaction } from "../../core/types.js";

const tx = (merchant_he: string, date: string, amount: number, pending = false): Transaction =>
  ({ date, merchant_he, merchant_en: "", amount, charge_amount: amount, transaction_type_he: "רגילה", notes: pending ? "עסקה בקליטה" : null, category_en: "Transport" }) as unknown as Transaction;

test("a hold of 100 and a real 35 are flagged: the hold is counted twice", () => {
  const r = checkPendingCharges([tx("פנגו חניה", "2026-11-10", 100, true), tx("פנגו חניה", "2026-11-11", 35)], "2026-11-12");
  assert.equal(r.mismatches.length, 1);
  assert.equal(r.doubleCounted, 100);
  assert.equal(r.mismatches[0]!.real.charge_amount, 35);
});

test("equal amounts are left to the existing cleanup", () => {
  const r = checkPendingCharges([tx("פנגו חניה", "2026-11-10", 35, true), tx("פנגו חניה", "2026-11-10", 35)], "2026-11-12");
  assert.equal(r.mismatches.length, 0);
});

test("another shop or a far-away charge is not a match", () => {
  const r = checkPendingCharges([tx("פנגו חניה", "2026-11-01", 100, true), tx("פנגו חניה", "2026-11-20", 35), tx("רמי לוי", "2026-11-02", 35)], "2026-11-12");
  assert.equal(r.mismatches.length, 0);
});

test("a lone hold is stale after five days, fresh before", () => {
  assert.equal(checkPendingCharges([tx("פנגו חניה", "2026-11-01", 100, true)], "2026-11-12").stale.length, 1);
  assert.equal(checkPendingCharges([tx("פנגו חניה", "2026-11-10", 100, true)], "2026-11-12").stale.length, 0);
});

test("each real charge absorbs only one hold", () => {
  const r = checkPendingCharges([tx("פנגו חניה", "2026-11-10", 100, true), tx("פנגו חניה", "2026-11-10", 50, true), tx("פנגו חניה", "2026-11-11", 35)], "2026-11-12");
  assert.equal(r.mismatches.length, 1);
});
