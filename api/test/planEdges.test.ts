/** Edges of the budget plan and the bills list: cycle over, bills above the budget, split and twin bills. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeBudgetPlan } from "../../core/spending/budgetPlan.js";
import { regularChargesForCycle, resolveRegularCharges } from "../../core/spending/regularCharges.js";
import { buildCycleReport } from "../../core/spending/pace.js";
import { mergeExtraCharges, type ExtraCharge } from "../../core/spending/extraCharges.js";
import { computeSpendingSummary, type SummaryInputs } from "../../core/summary.js";
import { grossForNet, computeSalary } from "../../core/salary/salaryCalc.js";
import type { ConfiguredCharge } from "../../core/household/fixedCharges.js";
import type { Transaction } from "../../core/types.js";

function tx(date: string, merchant: string, amount: number, extra: Partial<Transaction> = {}): Transaction {
  return {
    date, merchant_he: merchant, merchant_en: merchant, amount, charge_amount: amount,
    transaction_type_he: "רגילה", category_he: null, category_en: "Groceries", notes: null, merchant_known: true,
    ...extra,
  };
}
const split = (date: string, merchant: string, amount: number, back: number) =>
  tx(date, merchant, amount, { reimbursement: back, effective_amount: amount - back });
const only = (id: string) => resolveRegularCharges().filter((r) => r.id === id);
const NOV = { cycleStart: "2026-11-10", cycleDay: 10 };

function monthly(id: string, name: string, amount: number): ConfiguredCharge {
  return { id, name_en: name, amount, category_en: "Housing", from_month: "2026-01", through_month: "2035-12" };
}
function summary(over: Partial<SummaryInputs>) {
  return computeSpendingSummary({
    months: [], paceReport: null, fixedCharges: [], reports: {}, referenceDate: new Date(2026, 10, 16),
    livingBudget: { segments: [{ amount: 5000, from_month: "2026-01", through_month: "2035-12" }] },
    ...over,
  });
}

test("last day of the cycle: 1 day left; the day after: finished, 0 days left", () => {
  const txs = [tx("2026-11-12", "Supermarket", 1000)];
  const last = computeBudgetPlan(txs, 3340, { ...NOV, referenceDate: new Date(2026, 11, 9) })!;
  assert.deepEqual([last.daysLeft, last.dayIndex, last.perDayLeft], [1, 30, 2000]);
  const over = computeBudgetPlan(txs, 3340, { ...NOV, referenceDate: new Date(2026, 11, 10) })!;
  assert.deepEqual([over.daysLeft, over.dayIndex, over.perDayLeft], [0, 30, 0]);
  assert.deepEqual([over.tone, over.status, over.moneyLeft], ["good", "Finished within budget", 2340]);
  const short = computeBudgetPlan(txs, 900, { ...NOV, referenceDate: new Date(2026, 11, 10) })!;
  assert.deepEqual([short.tone, short.status], ["bad", "Over budget"]);
});

test("a finished cycle is judged by what was spent, not by a bill that never came", () => {
  // 1,300 budget, 1,000 spent, 340 still held for hairdresser and nails: it finished with 300 left.
  const plan = computeBudgetPlan([tx("2026-11-12", "Supermarket", 1000)], 1300, { ...NOV, referenceDate: new Date(2026, 11, 10) })!;
  assert.deepEqual([plan.moneyLeft, plan.tone, plan.status], [300, "good", "Finished within budget"]);
});

test("summary of a cycle that ended and waits for its statement: 0 days left, not the new cycle's", () => {
  const s = summary({ monthKey: "cycle:2026-11-10", referenceDate: new Date(2026, 11, 12) });
  assert.equal(s.cycle_end, "2026-12-09");
  assert.equal(s.days_left_in_cycle, 0);
  assert.equal(s.daily_budget_left, 0);
  assert.equal(summary({ monthKey: "cycle:2026-11-10" }).days_left_in_cycle, 24);
});

test("bills bigger than the budget are never 'On track'", () => {
  const plan = computeBudgetPlan([], 5000, {
    ...NOV, referenceDate: new Date(2026, 10, 10), configuredCharges: [
      { ...monthly("big", "Yearly insurance", 6000), schedule: "once", charge_date: "2026-11-20" },
    ],
  })!;
  assert.equal(plan.bills, 6340);
  assert.equal(plan.flexBudget, 0);
  assert.equal(plan.tone, "bad");
});

test("a split bill is still the bill: it is charged, not everyday spending plus a second set-aside", () => {
  const history = ["2026-08-19", "2026-09-19", "2026-10-19"].map((d) => tx(d, "OPENAI *CHATGPT SUBSCR", 370));
  const plan = computeBudgetPlan([split("2026-11-19", "OPENAI *CHATGPT SUBSCR", 370, 200)], 5000, {
    ...NOV, referenceDate: new Date(2026, 10, 20), history,
  })!;
  const gpt = plan.regularCharges.find((r) => r.id === "chatgpt")!;
  assert.deepEqual([gpt.state, gpt.amount], ["posted", 170]);
  assert.equal(plan.flexSpent, 0);
  assert.equal(plan.bills, 170 + 340);
});

test("a bill somebody paid back in full has come: nothing more is held, and the next one keeps its amount", () => {
  const history = ["2026-09-03", "2026-10-03", "2026-11-03"].map((d) => tx(d, "ועד הבית", 450));
  const paid = split("2026-12-03", "ועד הבית", 450, 450);
  const now = regularChargesForCycle(only("vaad"), [paid], history, "2026-11-10", "2026-12-09", "2026-12-05")[0];
  assert.deepEqual([now.state, now.amount], ["posted", 0]);
  const next = regularChargesForCycle(only("vaad"), [], [...history, paid], "2026-12-10", "2027-01-09", "2026-12-10")[0];
  assert.deepEqual([next.state, next.date, next.amount], ["due", "2027-01-03", 450]);
});

test("small top-ups and refunds are still not the bill", () => {
  const gpt = resolveRegularCharges();
  const st = (t: Transaction) => regularChargesForCycle(gpt, [t], [], "2026-11-10", "2026-12-09", "2026-11-20").find((r) => r.id === "chatgpt")!;
  assert.equal(st(tx("2026-11-19", "OPENAI", 40)).state, "unknown");
  assert.equal(st(tx("2026-11-19", "OPENAI", -370)).state, "unknown");
});

test("two identical bills on one day are two: the second one is not held any more", () => {
  const rules = resolveRegularCharges({ vaad: { dupCycle: "2026-12-10" } }).filter((r) => r.id === "vaad");
  const history = [tx("2026-10-03", "ועד הבית", 450), tx("2026-11-03", "ועד הבית", 450)];
  const twins = [tx("2026-12-15", "ועד הבית", 450), tx("2026-12-15", "ועד הבית", 450)];
  const run = (past: Transaction[], now: Transaction[]) =>
    regularChargesForCycle(rules, now, past, "2026-12-10", "2027-01-09", "2026-12-16")[0];
  assert.deepEqual([run(history, twins).state, run(history, twins).amount], ["posted", 900]);
  // The same two rows also sit in the history (the open cycle's snapshot): still two, not four.
  const copy = twins.map((t) => ({ ...t }));
  assert.equal(run([...history, ...copy], twins).amount, 900);
  // A hold and the real charge of one purchase, left in the history by two snapshots, stay one.
  const hold = tx("2026-12-15", "ועד הבית", 450, { notes: "עסקה בקליטה" });
  const one = run([...history, hold, tx("2026-12-15", "ועד הבית", 450)], [tx("2026-12-15", "ועד הבית", 450)]);
  assert.deepEqual([one.state, one.amount], ["due", 450]);
});

test("the summary counts through the day it is given, not the server's clock", () => {
  const partial = { key: "2020-12-10", label: "", billing_date: "2020-12-10", partial: true, saved_at: "2020-12-09T20:00:00Z" };
  const report = {
    metadata: { billing_date: "2020-12-10", provisional: true }, total_spent: 0, transaction_count: 0,
    date_range: ["", ""] as [string, string], by_category: [], top_merchants: [], unknown_merchants: [],
    transactions: [tx("2020-12-10", "Cafe", 40), tx("2020-12-14", "Cafe", 60)],
  };
  const s = summary({
    months: [partial], reports: { [partial.key]: report }, monthKey: "cycle:2020-12-10",
    referenceDate: new Date(2020, 11, 12),
    livingBudget: { segments: [{ amount: 5000, from_month: "2020-01", through_month: "2020-12" }] },
  });
  assert.equal(s.spent.counted_against_budget, 40);
});

test("a cycle that starts on another day keeps its monthly charges and its end", () => {
  const report = buildCycleReport([], "2026-11-15", "2026-12-14", {
    today: new Date(2026, 11, 12), configuredCharges: [monthly("flat-rent", "Flat rent", 4000)],
  });
  assert.equal(report.total_spent, 4000);
  assert.equal(report.transactions[0].date, "2026-11-15");
  assert.equal(report.metadata.in_progress, true);
});

test("set_aside leaves out a bill already counted as a charge entered under Budget", () => {
  const history = ["2026-08-20", "2026-09-20", "2026-10-20"].map((d) => tx(d, "ועד הבית", 450));
  const s = summary({
    monthKey: "cycle:2026-11-10", fixedCharges: [monthly("vaad", "Vaad bayit", 450)],
    paceReport: {
      metadata: {}, total_spent: 0, transaction_count: 3, date_range: ["", ""], by_category: [],
      top_merchants: [], unknown_merchants: [], transactions: history,
    },
  });
  assert.equal(s.spent.counted_against_budget, 450);
  assert.deepEqual(s.set_aside.map((r) => r.name).filter((n) => /vaad/i.test(n)), []);
});

test("a refund on the second card is not taken for the purchase on the statement", () => {
  const refund: ExtraCharge = {
    id: "XC|1", card: "XC", date: "2026-11-13", merchant: "TRAIN CO", name_en: "Train Co", amount: -80, currency: "ILS",
    charge_ils: -80, status: "posted", category_en: "Tourism",
  };
  const rows = mergeExtraCharges([tx("2026-11-12", "TRAIN CO", 80)], [refund], "2026-11-10");
  assert.equal(rows.reduce((s, t) => s + t.charge_amount, 0), 0);
  const same = mergeExtraCharges([tx("2026-11-12", "TRAIN CO", 80)], [{ ...refund, amount: 80, charge_ils: 80 }], "2026-11-10");
  assert.equal(same.length, 1);
});

test("the next shekel after a full bracket is taxed at the next rate", () => {
  assert.equal(computeSalary({ gross: 18999 }).marginalIncomeTaxRate, 0.2);
  assert.equal(computeSalary({ gross: 19000 }).marginalIncomeTaxRate, 0.31);
});

test("net → gross also works in a month with a tax refund (gross below the net)", () => {
  const input = { pensionBase: 0, yearToDate: { months: 10, taxable: 150000, taxPaid: 30000 } };
  const gross = grossForNet(16000, input)!;
  assert.ok(gross < 16000, `${gross}`);
  assert.ok(Math.abs(computeSalary({ ...input, gross }).net - 16000) < 2);
});
