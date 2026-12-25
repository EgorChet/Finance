/**
 * The colour of the budget card. It must never give false hope: green only when at least 90% of what
 * is still needed is left, where "needed" is everything after today plus the part of today's usual
 * spending that hasn't happened yet.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeBudgetPlan, type BudgetPlan } from "../../core/spending/budgetPlan.js";
import type { ConfiguredCharge } from "../../core/household/fixedCharges.js";
import type { Transaction } from "../../core/types.js";

function tx(date: string, amount: number, extra: Partial<Transaction> = {}): Transaction {
  return {
    date, merchant_he: "Supermarket", merchant_en: "Supermarket", amount, charge_amount: amount,
    transaction_type_he: "רגילה", category_he: null, category_en: "Groceries", notes: null, merchant_known: true,
    ...extra,
  };
}
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Day `n` of the 30-day cycle 10 Nov – 9 Dec 2026. */
const day = (n: number) => new Date(2026, 10, 9 + n);
const BUDGET = 3340; // 340 is held for hairdresser and nails → 3,000 everyday money, an even 100 a day

/** `before` is spent on day 1 (or earlier than today), `today` on day n. */
function on(n: number, before: number, today: number | Transaction[] = 0, budget = BUDGET, extra = {}): BudgetPlan {
  const rows = before ? [tx(iso(day(n > 1 ? 1 : 0)), before)] : [];
  const now = typeof today === "number" ? (today ? [tx(iso(day(n)), today)] : []) : today;
  return computeBudgetPlan([...rows, ...now], budget, { cycleStart: "2026-11-10", cycleDay: 10, referenceDate: day(n), ...extra })!;
}
const verdict = (p: BudgetPlan) => [p.tone, p.status, p.allowanceRatio];
const RANK = { good: 0, warn: 1, bad: 2 } as const;

test("exactly on plan at the end of any day is green", () => {
  for (let n = 1; n <= 30; n++) {
    const p = on(n, (n - 1) * 100, 100);
    assert.equal(p.buffer, 0);
    assert.deepEqual(verdict(p), ["good", "On track", 1], `day ${n}`);
  }
});

test("a big overspend today is not hidden", () => {
  // On plan until day 15, then 1,000 today: 600 left, 1,500 needed after today.
  const p = on(15, 1400, 1000);
  assert.deepEqual([p.flexLeft, ...verdict(p)], [600, "bad", "Slow down", 0.4]);
});

test("last day: what today still needs counts until it is spent", () => {
  assert.deepEqual(verdict(on(30, 2990)), ["bad", "Slow down", 0.1]); // morning, 10 left of 100
  assert.deepEqual(verdict(on(30, 2940, 60)), ["bad", "Slow down", 0]); // 60 of 100 spent, 0 left
  assert.deepEqual(verdict(on(30, 2900)), ["good", "On track", 1]); // morning, the whole 100 left
  assert.deepEqual(verdict(on(30, 2900, 60)), ["good", "On track", 1]); // 40 left for the other 40
  assert.deepEqual(verdict(on(30, 2900, 101)).slice(0, 2), ["bad", "Over budget"]);
});

test("25% less left than needed is not green on any day", () => {
  for (const n of [5, 15, 24, 28]) {
    const need = (30 - n) * 100;
    assert.equal(on(n, 3000 - 0.75 * need - 100, 100).tone, "warn", `day ${n}`);
    assert.equal(on(n, 3000 - 0.74 * need - 100, 100).tone, "bad", `day ${n}`);
  }
});

test("25% more spent than planned: from the middle of the cycle on, not green", () => {
  const over = (n: number) => verdict(on(n, n * 125 - 100, 100));
  assert.deepEqual(over(15), ["warn", "Slow down a little", 0.75]);
  assert.equal(over(24)[0], "bad");
  assert.equal(over(28)[0], "bad");
  // Day 5: 125 over, 2,375 left for 2,500 — 95% of what is needed, green by the 90% rule (as before).
  assert.deepEqual(over(5), ["good", "On track", 0.95]);
});

test("only everyday spending dated today counts as today's: no bills, no repaid part, no refunds", () => {
  const today = iso(day(28));
  const base = on(28, 2790); // 210 left, 300 needed
  assert.deepEqual(verdict(base), ["bad", "Slow down", 0.7]);
  // A bill today is not everyday spending: the need stays 300 (Bezeq takes 30 from the everyday money).
  const bill = on(28, 2790, [tx(today, 30, { merchant_he: "בזק", merchant_en: "Bezeq" })]);
  assert.equal(bill.flexLeft, 180);
  assert.equal(bill.tone, "bad");
  assert.ok(bill.allowanceRatio < 0.65);
  // 100 charged, 80 paid back: 20 spent, so 80 is still needed today.
  assert.equal(on(28, 2790, [tx(today, 100, { reimbursement: 80, effective_amount: 20 })]).allowanceRatio, 0.679); // 190 / 280
  // A refund today adds to the money left but does not lift today's need above its 100.
  assert.equal(on(28, 2790, [tx(today, -30)]).allowanceRatio, 0.8); // 240 / 300
  // Net of the day: 50 spent, 30 back.
  assert.equal(on(28, 2790, [tx(today, 50), tx(today, -30)]).allowanceRatio, 0.679);
  // Yesterday's or tomorrow's rows are not today's.
  assert.equal(on(28, 2700, [tx(iso(day(27)), 100)]).allowanceRatio, 0.667); // 200 / 300
  assert.equal(on(28, 2700, [tx(iso(day(29)), 100)]).allowanceRatio, 0.667);
});

test("nothing needed any more: green only when the bills fit the budget", () => {
  const insurance = (amount: number): ConfiguredCharge => ({
    id: "ins", name_en: "Insurance", amount, category_en: "Other", from_month: "2026-11", through_month: "2026-11",
    schedule: "once", charge_date: "2026-12-09",
  });
  assert.equal(on(10, 0, 0, 5000, { configuredCharges: [insurance(4660)] }).tone, "good");
  assert.equal(on(10, 0, 0, 5000, { configuredCharges: [insurance(4661)] }).tone, "bad");
});

// ── Random cycles ──────────────────────────────────────────────────────────────────────
let seed = 20261;
/** mulberry32: integer maths only, so it neither loses precision nor falls into a short loop. */
function rnd(): number {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const money = (max: number) => Math.round(rnd() * max * 100) / 100;

interface Case { ref: Date; start: Date; cycleDay: number; budget: number; history: Transaction[]; length: number; n: number }
function randomCase(withHistory: boolean): Case {
  const cycleDay = [1, 10, 10, 28][Math.floor(rnd() * 4)];
  const start = new Date(2025 + Math.floor(rnd() * 3), Math.floor(rnd() * 12), cycleDay);
  const next = new Date(start.getFullYear(), start.getMonth() + 1, cycleDay);
  const length = Math.round((next.getTime() - start.getTime()) / 86400000);
  const n = rnd() < 0.2 ? length : 1 + Math.floor(rnd() * length);
  const history: Transaction[] = [];
  // Small past cycles: they teach a curve without making this one "tight".
  if (withHistory)
    for (let i = 1; i <= 170; i++)
      if (rnd() < 0.7) history.push(tx(iso(new Date(start.getFullYear(), start.getMonth(), start.getDate() - i)), 0.01 + money(rnd() < 0.05 ? 60 : 8)));
  return { ref: new Date(start.getFullYear(), start.getMonth(), start.getDate() + n - 1), start, cycleDay, budget: 341 + money(9000), history, length, n };
}
const dateOf = (c: Case, d: number) => iso(new Date(c.start.getFullYear(), c.start.getMonth(), c.start.getDate() + d - 1));
const run = (c: Case, rows: Transaction[]) =>
  computeBudgetPlan(rows, c.budget, { cycleStart: iso(c.start), cycleDay: c.cycleDay, referenceDate: c.ref, history: c.history })!;
/** What is needed from now on, worked out from the chart line only. */
function needOf(p: BudgetPlan, spentToday: number): number {
  const until = p.planByDay[p.dayIndex - 1];
  const before = p.dayIndex > 1 ? p.planByDay[p.dayIndex - 2] : 0;
  return p.flexBudget - until + Math.max(0, until - before - Math.max(0, spentToday));
}

test("random cycles: green never appears with less than 90% of the need left; amounts add up", () => {
  let green = 0;
  for (let i = 0; i < 3000; i++) {
    const c = randomCase(rnd() < 0.7);
    const rows: Transaction[] = [];
    for (let d = 1; d <= c.n; d++) if (rnd() < 0.8) rows.push(tx(dateOf(c, d), money((c.budget / c.length) * 2.4) * (rnd() < 0.06 ? -1 : 1)));
    const p = run(c, rows);
    const today = rows.filter((t) => t.date === dateOf(c, c.n)).reduce((s, t) => s + t.charge_amount, 0);
    const need = needOf(p, today);
    if (p.tone === "good") {
      green++;
      assert.ok(p.flexLeft >= 0 && p.moneyLeft >= 0);
      assert.ok(p.flexLeft >= 0.9 * need - 0.02, `${p.flexLeft} left, ${need} needed`);
    }
    // The amounts on the card do not come from the colour's need.
    const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.011, `${a} vs ${b}`);
    near(p.buffer, p.plannedSoFar - p.flexSpent);
    near(p.flexLeft, p.flexBudget - p.flexSpent);
    near(p.perDayLeft, Math.max(0, p.flexLeft) / p.daysLeft);
    near(p.planPerDayAhead, (p.flexBudget - (p.dayIndex > 1 ? p.planByDay[p.dayIndex - 2] : 0)) / p.daysLeft);
  }
  assert.ok(green > 300 && green < 2700, `${green} green of 3000`);
});

test("random cycles: spending more today never improves the colour", () => {
  let tight = 0;
  for (let i = 0; i < 400; i++) {
    const c = randomCase(rnd() < 0.7);
    // Past cycles of a normal size here, so tight cycles are covered as well.
    if (rnd() < 0.5) c.history = c.history.map((t) => ({ ...t, amount: t.amount * 40, charge_amount: t.charge_amount * 40 }));
    const rows: Transaction[] = [];
    for (let d = 1; d < c.n; d++) if (rnd() < 0.8) rows.push(tx(dateOf(c, d), money((c.budget / c.length) * 2.2) * (rnd() < 0.06 ? -1 : 1)));
    let last = -1;
    for (let k = 0; k <= 25; k++) {
      const today = (c.budget / c.length) * 0.12 * k;
      const p = run(c, today ? [...rows, tx(dateOf(c, c.n), Math.round(today * 100) / 100)] : rows);
      assert.ok(RANK[p.tone] >= last, `day ${c.n}/${c.length}: ${today} today made it ${p.tone}`);
      last = RANK[p.tone];
      if (p.tight) tight++;
    }
  }
  assert.ok(tight > 100, `${tight} tight`);
});

test("random learned curves: spending exactly the plan, day by day, is always green", () => {
  let learned = 0;
  for (let i = 0; i < 1000; i++) {
    const c = randomCase(rnd() < 0.8);
    const line = run(c, []);
    if (line.curve.learned) learned++;
    const rows: Transaction[] = [];
    for (let d = 1; d <= c.n; d++) {
      const step = Math.round((line.planByDay[d - 1] - (d > 1 ? line.planByDay[d - 2] : 0)) * 100) / 100;
      if (step > 0) rows.push(tx(dateOf(c, d), step));
    }
    const p = run(c, rows);
    assert.equal(p.tight, null);
    assert.ok(Math.abs(p.buffer) < 0.011);
    assert.deepEqual([p.tone, p.status], ["good", "On track"], `day ${c.n}/${c.length}, ${p.flexLeft} left`);
  }
  assert.ok(learned > 500);
});
