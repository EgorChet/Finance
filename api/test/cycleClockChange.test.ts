/** Days of a cycle counted on the phone's clock in Israel, where one cycle a year has a 23-hour day. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeBudgetPlan } from "../../core/spending/budgetPlan.js";
import { configuredEverydayFromConfigAtDay } from "../../core/household/fixedCharges.js";
import { billingCycleProgress, getBillingCycle } from "../../core/spending/pace.js";
import type { Transaction } from "../../core/types.js";

// Node reads TZ again when it is assigned; each test file runs in its own process.
process.env.TZ = "Asia/Jerusalem";

function tx(date: string, amount: number): Transaction {
  return {
    date, merchant_he: "Supermarket", merchant_en: "Supermarket", amount, charge_amount: amount,
    transaction_type_he: "רגילה", category_he: null, category_en: "Groceries", notes: null, merchant_known: true,
  };
}

test("the clocks really change inside the cycle under test (27 March 2026)", () => {
  assert.notEqual(new Date(2026, 2, 26).getTimezoneOffset(), new Date(2026, 2, 28).getTimezoneOffset());
});

test("10 March – 9 April has 31 days and every date keeps its day number", () => {
  assert.equal(getBillingCycle(new Date(2026, 2, 28), 10).cycleLength, 31);
  assert.equal(getBillingCycle(new Date(2026, 2, 28), 10).dayIndex, 19);
  const last = billingCycleProgress("2026-03-10", 10, new Date(2026, 3, 9));
  assert.deepEqual([last.dayIndex, last.cycleLength], [31, 31]);
});

test("the autumn change (25-hour day) and a cycle without a change are counted right too", () => {
  const oct = billingCycleProgress("2026-10-10", 10, new Date(2026, 10, 9));
  assert.deepEqual([oct.dayIndex, oct.cycleLength], [31, 31]);
  const feb = billingCycleProgress("2026-02-10", 10, new Date(2026, 2, 9));
  assert.deepEqual([feb.dayIndex, feb.cycleLength], [28, 28]);
});

test("budget card after the clock change: right plan, and today's charge is on the graph", () => {
  const plan = computeBudgetPlan([tx("2026-03-12", 400), tx("2026-04-01", 200)], 3440, {
    cycleStart: "2026-03-10",
    cycleDay: 10,
    referenceDate: new Date(2026, 3, 1),
  });
  assert.ok(plan);
  assert.equal(plan.dayIndex, 23);
  assert.equal(plan.daysLeft, 9);
  // Budget 3,440 − hairdresser 120 − nails 220 = 3,100 → an even 100 a day.
  assert.equal(plan.flexBudget, 3100);
  assert.equal(plan.planPerDay, 100);
  assert.equal(plan.plannedSoFar, 2300);
  assert.equal(plan.buffer, 1700);
  assert.equal(plan.actualByDay[21], 400);
  assert.equal(plan.actualByDay[22], 600);
});

test("a one-time charge entered under Budget keeps its day after the clock change", () => {
  const charge = {
    id: "gift", name_en: "Gift", amount: 300, category_en: "Other", from_month: "2026-03", through_month: "2026-03",
    schedule: "once" as const, charge_date: "2026-03-30",
  };
  // 30 March is day 21, so it isn't there yet on day 20.
  assert.equal(configuredEverydayFromConfigAtDay("2026-03-10", "2026-04-09", 20, [charge]), 0);
  assert.equal(configuredEverydayFromConfigAtDay("2026-03-10", "2026-04-09", 21, [charge]), 300);
});
