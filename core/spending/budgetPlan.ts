/**
 * "Am I on track?" — one rule, anchored to the living budget, shaped by your own habits.
 *
 * 1. Budget − committed charges = flexible money for the cycle. Committed = what you
 *    can't steer day to day: rent, car loan, Dev Institute, regular charges (bills and
 *    subscriptions, set aside until they post — see regularCharges.ts), standing orders (utilities, insurance, subscriptions), installment payments,
 *    charges dated before the cycle, and arnona. On real statements these were 1–6k a
 *    month and posted early, which used to paint whole months red.
 * 2. Spending curve: from your last completed cycles the app learns what share of the
 *    flexible spending is usually gone by each point of the cycle (e.g. 45% by day 10).
 *    Without enough history it falls back to an even split.
 * 3. Plan through the end of today = flexible money × curve. Buffer = plan − flexible spent.
 * 4. Colour: flexible money left vs what the plan still expects you to need: everything after
 *    today + the part of today's share you haven't spent yet (today's charges are already out of
 *    the money left; counting their need again turned the last days red with everything on plan).
 *      green  ≥ 90%  — keep going as usual
 *      yellow 75–90% — trim a little
 *      red    < 75%, or the money is already gone
 */
import type { Transaction } from "../types.js";
import {
  budgetSpendBreakdown,
  isCarLoanTransaction,
  isDevInstituteTransaction,
  isPendingTransaction,
  isRentTransaction,
  isVaadBayitTransaction,
} from "../household/householdBudget.js";
import {
  matchRegularCharge,
  regularChargesForCycle,
  resolveRegularCharges,
  rulesCoveredByConfigured,
  type RegularChargeOverrides,
  type RegularChargeRule,
  type RegularChargeStatus,
} from "./regularCharges.js";
import { effectiveSpend } from "../utils/transaction.js";
import { roundMoney } from "../utils/format.js";
import { monthYearLabel } from "../utils/displayLocale.js";
import { billingCycleProgress, getBillingCycle } from "./pace.js";
import { tightCycleAdvice, type TightCycleAdvice } from "./tightCycle.js";
import { configuredChargesForCycle, type ConfiguredCharge } from "../household/fixedCharges.js";

export type BudgetPlanTone = "good" | "warn" | "bad";

export const PLAN_GREEN_RATIO = 0.9;
export const PLAN_RED_RATIO = 0.75;

/** Completed cycles used to learn the spending curve. */
export const CURVE_CYCLES = 6;
/** Fewer than this → even split. */
export const CURVE_MIN_CYCLES = 3;
/** Learned curve is blended with an even split so one odd month can't bend it too far. */
export const CURVE_LEARNED_WEIGHT = 0.7;
const CURVE_POINTS = 30;

/**
 * Cumulative share of a cycle's flexible spending, sampled at CURVE_POINTS + 1 evenly
 * spaced points of the cycle (0 = start, 1 = end). Starts at 0, ends at 1, never falls.
 */
export interface SpendingCurve {
  points: number[];
  cyclesUsed: number;
  learned: boolean;
}

export interface BudgetPlan {
  tone: BudgetPlanTone;
  /** "On track", "Slow down a little", "Slow down", "Over budget", "Finished within budget". */
  status: string;
  budget: number;
  /** First day of the cycle (YYYY-MM-DD). */
  cycleStart: string;
  /** Committed charges posted so far + everything set aside for charges still to come. */
  bills: number;
  /** Committed charges by kind, for the details sheet (vaad reserve included). */
  committedRows: { kind: CommittedKind; label: string; amount: number; oneTimeDate?: string }[];
  /** Part of the set-aside money that is for vaad bayit (kept for older screens). */
  vaadReserve: number;
  /** Set aside for charges not posted yet: regular charges + charges added under Budget (vaad excluded). */
  upcomingReserve: number;
  /** Every regular charge and where it stands this cycle (charged / set aside / later). */
  regularCharges: RegularChargeStatus[];
  /** Set when the free money is clearly below what you usually spend: the gap and a way back. */
  tight: TightCycleAdvice | null;
  flexBudget: number;
  flexSpent: number;
  flexLeft: number;
  moneyLeft: number;
  spentOnCap: number;
  dayIndex: number;
  cycleLength: number;
  /** Days left including today. */
  daysLeft: number;
  /** Average plan per day over the whole cycle (flexBudget ÷ days). */
  planPerDay: number;
  /** What the plan expects you to spend per day for the rest of the cycle. */
  planPerDayAhead: number;
  plannedSoFar: number;
  /** plannedSoFar − flexSpent. Positive = under plan. */
  buffer: number;
  /** flexLeft ÷ daysLeft. */
  perDayLeft: number;
  /** flexLeft ÷ what is still needed (after today + the unspent part of today's share). Sets the tone. */
  allowanceRatio: number;
  curve: SpendingCurve;
  /** Cumulative flexible spend at the end of each day so far (index 0 = day 1). */
  actualByDay: number[];
  /** Planned cumulative flexible spend at the end of each day of the cycle. */
  planByDay: number[];
  /**
   * The plain comparison: what you spent by this day of the cycle, now and in each past cycle
   * (everyday = what the card paces; total = everything on the card incl. bills). Most recent first.
   */
  byThisDay: {
    /**
     * The day compared: the day the card data was last synced / uploaded (a hand-typed total
     * counts as today). Past cycles are counted through the same day.
     */
    day: number;
    /** Date the data is from (YYYY-MM-DD), or null when it's today's (hand-typed / no sync info). */
    dataAsOf: string | null;
    /** Days between the data and today (0 = up to date). */
    dataAgeDays: number;
    everyday: number;
    total: number;
    past: { cycleStart: string; label: string; everyday: number; total: number }[];
    /** 1 = the most of all listed cycles. */
    everydayRank: number;
    totalRank: number;
  } | null;
}


/**
 * Spending through day `dayIndex` of each past cycle, straight from the transactions — no
 * scaling, no curve. Cycles the loaded statements only half cover are skipped.
 */
export function pastCyclesByDay(
  history: Transaction[],
  cycleStart: string,
  cycleDay: number,
  dayIndex: number,
  rules: readonly RegularChargeRule[] = DEFAULT_RULES,
): { cycleStart: string; label: string; everyday: number; total: number }[] {
  const start = parseIsoDate(cycleStart);
  const buckets = new Map<number, { start: Date; everyday: number; total: number; full: number }>();
  for (const tx of history) {
    const amt = effectiveSpend(tx);
    if (!(amt > 0)) continue;
    const d = parseIsoDate(tx.date);
    const cycle = getBillingCycle(d, cycleDay);
    if (cycle.start >= start) continue;
    const key = cycle.start.getTime();
    let b = buckets.get(key);
    if (!b) {
      b = { start: cycle.start, everyday: 0, total: 0, full: 0 };
      buckets.set(key, b);
    }
    b.full += amt;
    const day = daysBetween(cycle.start, d) + 1;
    if (day > dayIndex) continue;
    b.total += amt;
    if (isFlexibleTransaction(tx, undefined, rules)) b.everyday += amt;
  }
  const all = [...buckets.values()];
  const fulls = all.map((b) => b.full).sort((a, b) => a - b);
  const medianFull = fulls.length ? fulls[Math.floor(fulls.length / 2)] : 0;
  return all
    .filter((b) => b.full >= medianFull * 0.5)
    .sort((a, b) => b.start.getTime() - a.start.getTime())
    .slice(0, 12)
    .map((b) => {
      const y = b.start.getFullYear();
      const m = String(b.start.getMonth() + 1).padStart(2, "0");
      const dd = String(b.start.getDate()).padStart(2, "0");
      return {
        cycleStart: `${y}-${m}-${dd}`,
        label: monthYearLabel(b.start.getMonth(), y),
        everyday: roundMoney(b.everyday),
        total: roundMoney(b.total),
      };
    });
}

function parseIsoDate(dateStr: string): Date {
  const [y, m, d] = dateStr.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}

function daysBetween(a: Date, b: Date): number {
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

const STANDING_ORDER = "הוראת קבע";
const INSTALLMENT_TYPES = new Set(["תשלומים", "רכישה בקרדיט"]);
const ARNONA_RE = /עיריית|ארנונה|arnona|municipality/i;

export type CommittedKind =
  | "rent"
  | "carLoan"
  | "devInstitute"
  | "vaad"
  | "regular"
  | "configured"
  | "upcoming"
  | "standingOrder"
  | "installment"
  | "arnona"
  | "earlier";

export const COMMITTED_LABELS: Record<CommittedKind, string> = {
  rent: "Flat rent",
  carLoan: "Car loan",
  devInstitute: "Dev Institute",
  vaad: "Vaad bayit",
  regular: "Regular charges",
  configured: "Charges you added",
  upcoming: "Coming up this cycle",
  standingOrder: "Standing orders",
  installment: "Installments",
  arnona: "Arnona",
  earlier: "Bought before the cycle, charged in it",
};

export function isInstallmentTransaction(tx: Transaction): boolean {
  return INSTALLMENT_TYPES.has(tx.transaction_type_he ?? "");
}

const DEFAULT_RULES = resolveRegularCharges();

/** Why a charge is committed (not day-to-day spending), or null when it's flexible. */
export function committedKind(
  tx: Transaction,
  cycleStart?: string,
  rules: readonly RegularChargeRule[] = DEFAULT_RULES,
): CommittedKind | null {
  if (isRentTransaction(tx)) return "rent";
  if (isCarLoanTransaction(tx)) return "carLoan";
  if (isDevInstituteTransaction(tx)) return "devInstitute";
  // Bills and subscriptions on the regular list (incl. hairdresser / nails) — known in advance.
  if (matchRegularCharge(tx, rules)) return "regular";
  if (isVaadBayitTransaction(tx)) return "vaad";
  // Charges entered under Budget (one-time or monthly) are known in advance, not day-to-day spending.
  if (tx.notes?.startsWith("fixed_charge:")) return "configured";
  if (isInstallmentTransaction(tx)) return "installment";
  if (tx.transaction_type_he === STANDING_ORDER) return "standingOrder";
  if (ARNONA_RE.test(`${tx.merchant_he ?? ""} ${tx.merchant_en ?? ""}`)) return "arnona";
  if (cycleStart && tx.date.slice(0, 10) < cycleStart && !tx.notes?.startsWith("fixed_charge:")) return "earlier";
  return null;
}

/** Day-to-day spending: everything on the cap that isn't committed. */
export function isFlexibleTransaction(
  tx: Transaction,
  cycleStart?: string,
  rules: readonly RegularChargeRule[] = DEFAULT_RULES,
): boolean {
  return committedKind(tx, cycleStart, rules) === null;
}

/**
 * Everything on a list split the way the budget card counts it: day-to-day ("everyday")
 * spending vs fixed charges (rent, loans, bills, subscriptions, installments, one-time charges,
 * charges dated before the cycle), with the fixed part by label. Same rule as the card and chip.
 */
export function spendingSplit(
  transactions: Transaction[],
  cycleStart?: string,
  rules: readonly RegularChargeRule[] = DEFAULT_RULES,
): { everyday: number; everydayPending: number; fixed: number; fixedRows: { label: string; amount: number }[] } {
  let everyday = 0;
  let everydayPending = 0;
  const rows = new Map<string, number>();
  for (const tx of transactions) {
    const amt = effectiveSpend(tx);
    const kind = committedKind(tx, cycleStart, rules);
    if (!kind) {
      everyday += amt;
      if (isPendingTransaction(tx)) everydayPending += amt;
      continue;
    }
    const label =
      kind === "configured"
        ? tx.merchant_en || tx.merchant_he
        : kind === "regular"
          ? (matchRegularCharge(tx, rules)?.name ?? COMMITTED_LABELS.regular)
          : COMMITTED_LABELS[kind];
    rows.set(label, (rows.get(label) ?? 0) + amt);
  }
  const all = [...rows.entries()].map(([label, amount]) => ({ label, amount: roundMoney(amount) }));
  return {
    everyday: roundMoney(everyday),
    everydayPending: roundMoney(everydayPending),
    fixed: roundMoney(all.reduce((s, r) => s + r.amount, 0)),
    // Refunds of a bill (negative rows) count in the total but aren't listed.
    fixedRows: all.filter((r) => r.amount >= 1).sort((a, b) => b.amount - a.amount),
  };
}

function median(values: number[]): number {
  const v = [...values].sort((a, b) => a - b);
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

export function evenCurve(): SpendingCurve {
  return {
    points: Array.from({ length: CURVE_POINTS + 1 }, (_, i) => i / CURVE_POINTS),
    cyclesUsed: 0,
    learned: false,
  };
}

/** Share of flexible spending usually gone by fraction `t` (0–1) of the cycle. */
export function curveAt(curve: SpendingCurve, t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const x = t * CURVE_POINTS;
  const i = Math.floor(x);
  const f = x - i;
  return curve.points[i] + (curve.points[i + 1] - curve.points[i]) * f;
}

/**
 * Learn the curve from completed cycles before `cycleStart`.
 * A purchase on day d of an L-day cycle lands at fraction d / L.
 */
export function learnSpendingCurve(
  history: Transaction[],
  cycleStart: string,
  cycleDay: number,
  rules: readonly RegularChargeRule[] = DEFAULT_RULES,
): SpendingCurve {
  const start = parseIsoDate(cycleStart);
  const buckets = new Map<number, { start: Date; length: number; byDay: number[] }>();
  for (const tx of history) {
    if (!isFlexibleTransaction(tx, undefined, rules)) continue;
    const amt = effectiveSpend(tx);
    if (!(amt > 0)) continue;
    const d = parseIsoDate(tx.date);
    const cycle = getBillingCycle(d, cycleDay);
    if (cycle.start >= start) continue;
    const key = cycle.start.getTime();
    let b = buckets.get(key);
    if (!b) {
      b = { start: cycle.start, length: cycle.cycleLength, byDay: new Array(cycle.cycleLength).fill(0) };
      buckets.set(key, b);
    }
    const day = Math.min(b.length, Math.max(1, daysBetween(b.start, d) + 1));
    b.byDay[day - 1] += amt;
  }

  // Drop cycles the loaded statements only half cover (much smaller than a typical cycle).
  const withTotals = [...buckets.values()]
    .map((b) => ({ ...b, total: b.byDay.reduce((s, v) => s + v, 0) }))
    .filter((b) => b.total > 0);
  const sortedTotals = withTotals.map((b) => b.total).sort((x, y) => x - y);
  const medianTotal = sortedTotals.length ? sortedTotals[Math.floor(sortedTotals.length / 2)] : 0;
  const recent = withTotals
    .filter((b) => b.total >= medianTotal * 0.5)
    .sort((a, b) => b.start.getTime() - a.start.getTime())
    .slice(0, CURVE_CYCLES);
  if (recent.length < CURVE_MIN_CYCLES) return evenCurve();

  const even = evenCurve().points;
  const samples: number[][] = Array.from({ length: CURVE_POINTS + 1 }, () => []);
  for (const b of recent) {
    const total = b.total;
    const cum: number[] = [0];
    let run = 0;
    for (const v of b.byDay) {
      run += v;
      cum.push(run / total);
    }
    for (let i = 0; i <= CURVE_POINTS; i++) {
      const x = (i / CURVE_POINTS) * b.length;
      const j = Math.floor(x);
      const f = x - j;
      samples[i].push(j >= b.length ? 1 : cum[j] + (cum[j + 1] - cum[j]) * f);
    }
  }
  // Each step (the share usually spent between two points) is averaged over the cycles without
  // the biggest one, then added up: one cycle with a huge day can't bend the curve, and a day
  // that's light in every cycle stays light. (A median of the running totals jumped whenever a
  // different cycle became the middle one — a quiet day showed as ₪400 of "usual" spending.)
  const steps: number[] = [0];
  for (let i = 1; i <= CURVE_POINTS; i++) {
    const vals = samples[i].map((v, c) => Math.max(0, v - samples[i - 1][c])).sort((a, b) => a - b);
    const kept = vals.length >= 3 ? vals.slice(0, -1) : vals;
    steps.push(kept.reduce((sum, v) => sum + v, 0) / Math.max(1, kept.length));
  }
  const totalSteps = steps.reduce((s, v) => s + v, 0);
  let run = 0;
  const learned = steps.map((v) => {
    run += v;
    return totalSteps > 0 ? run / totalSteps : 0;
  });
  const points = learned.map((v, i) => CURVE_LEARNED_WEIGHT * v + (1 - CURVE_LEARNED_WEIGHT) * even[i]);
  points[0] = 0;
  points[CURVE_POINTS] = 1;
  for (let i = 1; i <= CURVE_POINTS; i++) points[i] = Math.max(points[i], points[i - 1]);
  return { points, cyclesUsed: recent.length, learned: true };
}

export function computeBudgetPlan(
  cycleTransactions: Transaction[],
  budget: number | null,
  cycle: {
    cycleStart: string;
    cycleDay: number;
    referenceDate: Date;
    /** Past transactions to learn the spending curve from; omitted → even split. */
    history?: Transaction[];
    /** Charges entered under Budget; the ones not posted yet this cycle are set aside up front. */
    configuredCharges?: ConfiguredCharge[];
    /** When the card data was last synced / uploaded (ISO); "by day N" compares through that day. */
    dataAsOf?: string | null;
    /** Regular charges switched off / amounts fixed under Budget. */
    regularCharges?: RegularChargeOverrides | null;
  },
): BudgetPlan | null {
  if (budget == null || budget <= 0) return null;

  const { dayIndex, cycleLength, start, end } = billingCycleProgress(
    cycle.cycleStart,
    cycle.cycleDay,
    cycle.referenceDate,
  );
  // Once the cycle is over the day index stays on its last day, but no days are left.
  const ref = cycle.referenceDate;
  const todayIso = `${ref.getFullYear()}-${String(ref.getMonth() + 1).padStart(2, "0")}-${String(ref.getDate()).padStart(2, "0")}`;
  const daysLeft = todayIso > end ? 0 : Math.max(0, cycleLength - dayIndex + 1);

  const rules = resolveRegularCharges(cycle.regularCharges);
  const breakdown = budgetSpendBreakdown(cycleTransactions);
  // Rows keyed by label: charges you added are listed one by one, by name.
  const rows = new Map<string, { kind: CommittedKind; label: string; amount: number; oneTimeDate?: string }>();
  const addRow = (kind: CommittedKind, label: string, amount: number, oneTimeDate?: string) => {
    const cur = rows.get(label) ?? { kind, label, amount: 0, ...(oneTimeDate ? { oneTimeDate } : {}) };
    cur.amount += amount;
    rows.set(label, cur);
  };
  let committedPosted = 0;
  let flexToday = 0;
  const postedChargeIds = new Set<string>();
  for (const tx of cycleTransactions) {
    const kind = committedKind(tx, start, rules);
    if (tx.notes?.startsWith("fixed_charge:")) postedChargeIds.add(tx.notes.slice("fixed_charge:".length));
    if (!kind) {
      if (tx.date.slice(0, 10) === todayIso) flexToday += effectiveSpend(tx);
      continue;
    }
    const amount = effectiveSpend(tx);
    committedPosted += amount;
    const label =
      kind === "configured"
        ? tx.merchant_en || tx.merchant_he
        : kind === "regular"
          ? (matchRegularCharge(tx, rules)?.name ?? COMMITTED_LABELS.regular)
          : COMMITTED_LABELS[kind];
    addRow(kind, label, amount);
  }
  committedPosted = roundMoney(committedPosted);

  // Charges entered under Budget that fall in this cycle but aren't on the list yet (dated later).
  let upcomingReserve = 0;
  for (const charge of configuredChargesForCycle(start, cycle.configuredCharges ?? [], end)) {
    if (postedChargeIds.has(charge.id) || !(charge.amount > 0)) continue;
    upcomingReserve += charge.amount;
    const when = charge.charge_date ? ` (${charge.charge_date.slice(8, 10)}/${charge.charge_date.slice(5, 7)})` : "";
    addRow(
      "upcoming",
      `${charge.name_en}${when}`,
      charge.amount,
      charge.schedule === "once" ? charge.charge_date?.slice(0, 10) : undefined,
    );
  }

  // Regular charges expected this cycle (or late from the last one) that haven't posted yet.
  const regularCharges = regularChargesForCycle(rules, cycleTransactions, cycle.history, start, end, todayIso);
  // A bill you also entered under Budget is already counted there.
  const covered = rulesCoveredByConfigured(rules, configuredChargesForCycle(start, cycle.configuredCharges ?? [], end));
  let vaadReserve = 0;
  for (const r of regularCharges) {
    if (covered.has(r.id)) r.coveredByBudget = true;
    if (r.state !== "due" || !(r.amount > 0) || covered.has(r.id)) continue;
    if (r.id === "vaad") vaadReserve += r.amount;
    else upcomingReserve += r.amount;
    const when = r.date ? ` (${r.late ? "late, was due " : "≈"}${r.date.slice(8, 10)}/${r.date.slice(5, 7)})` : "";
    addRow("upcoming", `${r.name}${when}`, r.amount);
  }
  upcomingReserve = roundMoney(upcomingReserve);
  vaadReserve = roundMoney(vaadReserve);
  const bills = roundMoney(committedPosted + upcomingReserve + vaadReserve);
  const committedRows = [...rows.values()]
    .map((r) => ({ ...r, amount: roundMoney(r.amount) }))
    .filter((r) => r.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  const moneyLeft = roundMoney(budget - breakdown.spent);
  const flexBudget = roundMoney(Math.max(0, budget - bills));
  const flexSpent = roundMoney(Math.max(0, breakdown.spent - committedPosted));
  const flexLeft = roundMoney(flexBudget - flexSpent);

  const curve = cycle.history?.length
    ? learnSpendingCurve(cycle.history, start, cycle.cycleDay, rules)
    : evenCurve();
  const planShareAt = (day: number) => curveAt(curve, day / cycleLength);

  // "Usually spent by now" is through the end of today — the same moment as `flexSpent` (which
  // includes today's charges) and as the chart's plan line. What is usually still spent per day
  // and the tight-cycle advice keep counting from the start of today.
  const plannedSoFar = roundMoney(flexBudget * planShareAt(dayIndex));
  const plannedBeforeToday = roundMoney(flexBudget * planShareAt(dayIndex - 1));
  const tight = cycle.history?.length
    ? tightCycleAdvice(cycle.history, {
        cycleStart: start,
        cycleDay: cycle.cycleDay,
        isFlexible: (tx) => isFlexibleTransaction(tx, undefined, rules),
        flexLeft,
        daysLeft,
        cycleLength,
        shareSoFar: planShareAt(dayIndex - 1),
        maxCycles: CURVE_CYCLES,
      })
    : null;
  const expectedAhead = roundMoney(flexBudget - plannedBeforeToday);
  const buffer = roundMoney(plannedSoFar - flexSpent);
  const planPerDay = cycleLength > 0 ? roundMoney(flexBudget / cycleLength) : 0;
  const planPerDayAhead = daysLeft > 0 ? roundMoney(expectedAhead / daysLeft) : 0;
  const perDayLeft = daysLeft > 0 ? roundMoney(Math.max(0, flexLeft) / daysLeft) : 0;
  // The colour's need: after today + what's left of today's share. Spending over today's share takes
  // from the money left but never lowers the need further, so a big overspend today always shows.
  // A refund today doesn't raise it above today's share. Only the colour uses this, not the amounts.
  const expectedToday = plannedSoFar - plannedBeforeToday;
  const needAhead = roundMoney(
    flexBudget - plannedSoFar + Math.max(0, expectedToday - Math.max(0, flexToday)),
  );
  // Nothing needed because the bills take more than the budget is "already gone", not on track.
  const allowanceRatio = needAhead > 0 ? flexLeft / needAhead : flexLeft >= 0 && bills <= budget ? 1 : 0;

  let tone: BudgetPlanTone;
  let status: string;
  // A finished cycle is judged by what was spent: a bill that never came no longer holds money.
  if (moneyLeft < 0 || (flexLeft < 0 && daysLeft > 0)) {
    tone = "bad";
    status = "Over budget";
  } else if (daysLeft === 0) {
    tone = "good";
    status = "Finished within budget";
  } else if (allowanceRatio >= PLAN_GREEN_RATIO) {
    tone = "good";
    status = "On track";
  } else if (allowanceRatio >= PLAN_RED_RATIO) {
    tone = "warn";
    status = "Slow down a little";
  } else {
    tone = "bad";
    status = "Slow down";
  }

  // A tight cycle is never green: the scaled "usual pace" can look fine while the free money is
  // far below what you normally live on. Red when you're short by over a quarter of the usual.
  if (tight && moneyLeft >= 0 && flexLeft >= 0) {
    if (tone !== "bad") tone = tight.shortBy > tight.needAhead * 0.25 ? "bad" : "warn";
    status = "Tight cycle";
  }

  // Daily series for the chart.
  const startDate = parseIsoDate(start);
  const perDay = new Array(cycleLength).fill(0);
  for (const tx of cycleTransactions) {
    if (!isFlexibleTransaction(tx, start, rules)) continue;
    const day = daysBetween(startDate, parseIsoDate(tx.date)) + 1;
    if (day < 1 || day > dayIndex) continue;
    perDay[day - 1] += effectiveSpend(tx);
  }
  const actualByDay: number[] = [];
  let run = 0;
  for (let d = 0; d < dayIndex; d++) {
    run += perDay[d];
    actualByDay.push(roundMoney(run));
  }
  // A manual "spent so far" entry has no per-charge dates — put the gap on today.
  if (actualByDay.length && actualByDay[actualByDay.length - 1] < flexSpent) {
    actualByDay[actualByDay.length - 1] = flexSpent;
  }
  const planByDay = Array.from({ length: cycleLength }, (_, i) =>
    roundMoney(flexBudget * planShareAt(i + 1)),
  );

  // Plain "have we ever spent this much by day N?" — counted the same way as the past cycles,
  // through the day the card data is from (last sync / upload), not the last day with a charge:
  // a quiet week after a sync is real data and must count.
  let byThisDay: BudgetPlan["byThisDay"] = null;
  if (cycle.history?.length && dayIndex >= 1) {
    let datedEveryday = 0;
    let latestChargeDay = 0;
    for (const tx of cycleTransactions) {
      if (tx.notes?.startsWith("fixed_charge:")) continue;
      const day = daysBetween(startDate, parseIsoDate(tx.date)) + 1;
      if (day < 1 || day > dayIndex) continue;
      latestChargeDay = Math.max(latestChargeDay, day);
      if (isFlexibleTransaction(tx, undefined, rules) && effectiveSpend(tx) > 0) datedEveryday += effectiveSpend(tx);
    }
    // A hand-typed "spent so far" total is as of now.
    const manualTotal = flexSpent > datedEveryday + 1;
    let compareDay = dayIndex;
    let dataAsOfDate: string | null = null;
    if (!manualTotal && cycle.dataAsOf) {
      const synced = new Date(cycle.dataAsOf);
      if (!Number.isNaN(synced.getTime())) {
        const local = new Date(synced.getFullYear(), synced.getMonth(), synced.getDate());
        const day = daysBetween(startDate, local) + 1;
        // A charge dated after the sync means the data reaches at least that day.
        compareDay = Math.min(dayIndex, Math.max(1, day, latestChargeDay));
        if (compareDay < dayIndex) {
          const y = local.getFullYear();
          const m = String(local.getMonth() + 1).padStart(2, "0");
          const d = String(local.getDate()).padStart(2, "0");
          dataAsOfDate = `${y}-${m}-${d}`;
        }
      }
    }

    const past = pastCyclesByDay(cycle.history, start, cycle.cycleDay, compareDay, rules);
    if (past.length) {
      let everyday = 0;
      let total = 0;
      for (const tx of cycleTransactions) {
        const amt = effectiveSpend(tx);
        if (!(amt > 0)) continue;
        const day = daysBetween(startDate, parseIsoDate(tx.date)) + 1;
        // Past cycles are counted by purchase date, days 1..N — so is this one. Rows dated before
        // the cycle (yesterday's purchases, old installments) belong to earlier cycles there.
        if (day < 1 || day > compareDay) continue;
        total += amt;
        if (isFlexibleTransaction(tx, undefined, rules)) everyday += amt;
      }
      if (manualTotal) everyday = Math.max(everyday, flexSpent);
      total = Math.max(total, everyday);
      byThisDay = {
        day: compareDay,
        dataAsOf: dataAsOfDate,
        dataAgeDays: dayIndex - compareDay,
        everyday: roundMoney(everyday),
        total: roundMoney(total),
        past,
        everydayRank: 1 + past.filter((p) => p.everyday > everyday).length,
        totalRank: 1 + past.filter((p) => p.total > total).length,
      };
    }
  }

  return {
    tone,
    status,
    budget,
    cycleStart: start,
    bills,
    committedRows,
    vaadReserve,
    upcomingReserve,
    regularCharges,
    tight,
    flexBudget,
    flexSpent,
    flexLeft,
    moneyLeft,
    spentOnCap: breakdown.spent,
    dayIndex,
    cycleLength,
    daysLeft,
    planPerDay,
    planPerDayAhead,
    plannedSoFar,
    buffer,
    perDayLeft,
    allowanceRatio: Math.round(allowanceRatio * 1000) / 1000,
    curve,
    actualByDay,
    planByDay,
    byThisDay,
  };
}

/** "₪420 under plan" / "₪310 over plan" / "Right on plan". */
export function budgetPlanBufferLabel(plan: BudgetPlan, format: (n: number) => string): string {
  if (Math.abs(plan.buffer) < 1) return "Right on plan";
  return plan.buffer > 0 ? `${format(plan.buffer)} under plan` : `${format(Math.abs(plan.buffer))} over plan`;
}

export function budgetPlanToneClass(tone: BudgetPlanTone): string {
  if (tone === "good") return "metric-card-budget--ok";
  if (tone === "warn") return "metric-card-budget--low";
  return "metric-card-budget--over";
}
