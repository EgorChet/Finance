/** The budget card's numbers, checked by hand on a small cycle — the figures plans are built on. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { committedKind, computeBudgetPlan } from "../../core/spending/budgetPlan.js";
import { regularChargesForCycle, resolveRegularCharges } from "../../core/spending/regularCharges.js";
import { dedupeAcrossSnapshots } from "../../core/utils/transaction.js";
import type { Transaction } from "../../core/types.js";

function tx(date: string, merchant: string, amount: number, extra: Partial<Transaction> = {}): Transaction {
  return {
    date,
    merchant_he: merchant,
    merchant_en: merchant,
    amount,
    charge_amount: amount,
    transaction_type_he: "רגילה",
    category_he: null,
    category_en: "Groceries",
    notes: null,
    merchant_known: true,
    ...extra,
  };
}

const cycle = [
  tx("2026-11-09", "Shop the day before", 500), // bought before the cycle → a bill, not everyday
  tx("2026-11-10", "Flat rent", 6900, { notes: "fixed_charge:flat-rent" }),
  tx("2026-11-10", "Supermarket", 300),
  tx("2026-11-12", "Cafe", 100),
  tx("2026-11-12", "Bezeq", 160),
];

test("everyday money = budget − bills; per day = what's left ÷ days left incl. today", () => {
  const plan = computeBudgetPlan(cycle, 10000, {
    cycleStart: "2026-11-10",
    cycleDay: 10,
    referenceDate: new Date(2026, 10, 16),
  });
  assert.ok(plan);
  assert.equal(plan.dayIndex, 7);
  assert.equal(plan.cycleLength, 30);
  assert.equal(plan.daysLeft, 24);
  // Bills: 500 (before the cycle) + 6900 rent + 160 Bezeq, plus hairdresser 120 and nails 220 set aside.
  assert.equal(plan.bills, 7900);
  assert.equal(plan.flexBudget, 2100);
  assert.equal(plan.flexSpent, 400);
  assert.equal(plan.flexLeft, 1700);
  assert.equal(plan.perDayLeft, 70.83);
  // No history → even split: through today (day 7 of 30) the plan is 2100 × 7/30, like the chart.
  assert.equal(plan.plannedSoFar, 490);
  assert.equal(plan.buffer, 90);
  assert.deepEqual(plan.actualByDay, [300, 300, 400, 400, 400, 400, 400]);
});

test("arnona is set aside only in the cycle it's expected in, not a cycle early", () => {
  const rules = resolveRegularCharges().filter((r) => r.id === "arnona");
  const history = [
    tx("2026-05-16", "ארנונה", 1527),
    tx("2026-07-13", "ארנונה", 1575),
    tx("2026-09-11", "ארנונה", 1546),
  ];
  // Expected ≈ 13 Nov: after the Oct 10 – Nov 9 cycle ends.
  const oct = regularChargesForCycle(rules, [], history, "2026-10-10", "2026-11-09", "2026-10-16");
  assert.equal(oct[0].state, "later");
  const nov = regularChargesForCycle(rules, [], history, "2026-11-10", "2026-12-09", "2026-11-10");
  assert.equal(nov[0].state, "due");
  assert.equal(nov[0].amount, 1546);
});

test("'by this day' counts this cycle like the past ones: purchases dated in the cycle only", () => {
  const history = [
    ...["2026-08", "2026-09", "2026-10"].flatMap((ym) => [tx(`${ym}-11`, "Supermarket", 350), tx(`${ym}-25`, "Supermarket", 900)]),
    ...cycle,
  ];
  const plan = computeBudgetPlan(cycle, 10000, {
    cycleStart: "2026-11-10",
    cycleDay: 10,
    referenceDate: new Date(2026, 10, 16),
    history,
  });
  assert.ok(plan?.byThisDay);
  // 300 + 100 — the ₪500 bought on the 9th is not part of "by day 7 of this cycle".
  assert.equal(plan.byThisDay.everyday, 400);
  assert.equal(plan.byThisDay.everydayRank, 1);
  assert.deepEqual(plan.byThisDay.past.map((p) => p.everyday), [350, 350, 350]);
});

test("history keeps two identical charges from one statement, drops copies from another", () => {
  const a = tx("2026-10-10", "EV EDGE", 175);
  const merged = dedupeAcrossSnapshots([
    [a, { ...a }, tx("2026-10-12", "Cafe", 20)],
    [{ ...a }, { ...a }],
  ]);
  assert.equal(merged.filter((t) => t.merchant_he === "EV EDGE").length, 2);
  assert.equal(merged.length, 3);
});

test("the ₪50 EV Edge subscription is a bill; its ₪175 top-ups and small charges stay everyday", () => {
  const rules = resolveRegularCharges();
  const sub = (date: string) => tx(date, "אי.וי. אדג' בע\"מ", 50, { category_en: "Transport" });
  const history = [sub("2026-08-19"), sub("2026-09-19"), sub("2026-10-19"), sub("2026-10-07"), tx("2026-10-10", "אי.וי. אדג' בע\"מ", 175)];
  // Posted this cycle → counted as a bill, not everyday.
  assert.equal(committedKind(sub("2026-11-19"), "2026-11-10", rules), "regular");
  assert.equal(committedKind(tx("2026-11-10", "אי.וי. אדג' בע\"מ", 175), "2026-11-10", rules), null);
  assert.equal(committedKind(tx("2026-11-12", "אי.וי. אדג' בע\"מ", 44.84), "2026-11-10", rules), null);
  // Not yet charged → set aside from the start of the cycle it is expected in (around the 19th).
  const dec = regularChargesForCycle(rules, [], [...history, sub("2026-11-19")], "2026-12-10", "2027-01-09", "2026-12-10").find((r) => r.id === "evedge");
  assert.deepEqual([dec?.state, dec?.amount, dec?.date], ["due", 50, "2026-12-19"]);
});

test("a split charge counts only your share: the graph, the usual-pace curve and 'by this day'", () => {
  const split = (date: string, merchant: string, raw: number, others: number) =>
    tx(date, merchant, raw, { reimbursement: others, effective_amount: raw - others });
  // Three past cycles: a small spend on day 3 and a dinner on day 20 — split in one history, plain ₪500 in the other.
  const past = (dinner: (d: string) => Transaction) =>
    ["2026-08", "2026-09", "2026-10"].flatMap((ym) => [tx(`${ym}-12`, "Cafe", 100), dinner(`${ym}-29`)]);
  const withSplit = past((d) => split(d, "Dinner", 1000, 500));
  const plain = past((d) => tx(d, "Dinner", 500));
  const run = (history: Transaction[], cycleTxs: Transaction[]) =>
    computeBudgetPlan(cycleTxs, 10000, { cycleStart: "2026-11-10", cycleDay: 10, referenceDate: new Date(2026, 10, 16), history });

  // This cycle: a ₪400 dinner on day 3 where others paid ₪150 → the graph steps by ₪250, not ₪400.
  const a = run(withSplit, [split("2026-11-12", "Dinner", 400, 150), tx("2026-11-14", "Cafe", 50)]);
  assert.ok(a);
  assert.deepEqual(a.actualByDay, [0, 0, 250, 250, 300, 300, 300]);
  assert.equal(a.flexSpent, 300);
  assert.equal(a.spentOnCap, 300);

  // History: the curve is learned from net amounts, and so are the past cycles in the comparison.
  const b = run(plain, [split("2026-11-12", "Dinner", 400, 150), tx("2026-11-14", "Cafe", 50)]);
  assert.ok(b);
  assert.deepEqual(a.curve.points, b.curve.points);
  assert.deepEqual(a.byThisDay?.past.map((p) => p.everyday), b.byThisDay?.past.map((p) => p.everyday));
  assert.equal(a.byThisDay?.everyday, 300);
});

test("on day 1 'usually spent by now' is the plan through today, not 0", () => {
  const plan = computeBudgetPlan([tx("2026-11-10", "Supermarket", 350)], 10000, {
    cycleStart: "2026-11-10",
    cycleDay: 10,
    referenceDate: new Date(2026, 10, 10),
  });
  assert.ok(plan);
  assert.equal(plan.dayIndex, 1);
  assert.ok(plan.plannedSoFar > 0);
  assert.equal(plan.buffer, Math.round((plan.plannedSoFar - plan.flexSpent) * 100) / 100);
});

test("a bill expected on the cycle's last day is held in the next cycle (the bank bills the 9th with the next statement)", () => {
  const rules = resolveRegularCharges().filter((r) => r.id === "electricity");
  const history = [tx("2026-07-09", "חברת החשמל", 700), tx("2026-09-09", "חברת החשמל", 900), tx("2026-11-09", "חברת החשמל", 850)];
  // Expected ≈ 9 Jan: the last day of the Dec 10 – Jan 9 cycle, but it is billed on the next statement.
  const dec = regularChargesForCycle(rules, [], history, "2026-12-10", "2027-01-09", "2026-12-19")[0];
  assert.deepEqual([dec.state, dec.date], ["later", "2027-01-09"]);
  const jan = regularChargesForCycle(rules, [], history, "2027-01-10", "2027-02-09", "2027-01-10")[0];
  assert.deepEqual([jan.state, jan.date], ["due", "2027-01-09"]);
  // Once it's on the January statement it counts as charged there, not in December.
  const charged = tx("2027-01-09", "חברת החשמל", 880);
  assert.equal(regularChargesForCycle(rules, [charged], history, "2027-01-10", "2027-02-09", "2027-01-12")[0].state, "posted");
  assert.equal(regularChargesForCycle(rules, [], [...history, charged], "2026-12-10", "2027-01-09", "2027-01-09")[0].state, "later");
});

test("a subscription expects its latest charge; utilities keep their averages", () => {
  const rules = resolveRegularCharges();
  const history = [
    tx("2026-09-19", "OPENAI *CHATGPT SUBSCR", 300),
    tx("2026-10-19", "OPENAI *CHATGPT SUBSCR", 310),
    tx("2026-11-19", "OPENAI *CHATGPT SUBSCR", 420),
    tx("2026-08-11", "מי נתניה", 250),
    tx("2026-10-11", "מי נתניה", 310),
    tx("2026-12-11", "מי נתניה", 400),
  ];
  const st = regularChargesForCycle(rules, [], history, "2026-12-10", "2027-01-09", "2026-12-10");
  const gpt = st.find((r) => r.id === "chatgpt")!;
  assert.deepEqual([gpt.amount, gpt.basis], [420, "last charge"]);
  const jan = regularChargesForCycle(rules, [], history, "2027-01-10", "2027-02-09", "2027-01-10");
  // Water: still the average of the last 3 (250, 310, 400).
  assert.equal(jan.find((r) => r.id === "water")!.amount, 320);
});
