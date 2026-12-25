/**
 * Regular charges: bills and subscriptions that come every month or every two months.
 * Each one is set aside in the cycle it's expected in, until the real charge posts.
 *
 * - Next date = the day of the month it usually posts (median of recent postings) that is nearest
 *   to one period (1 or 2 months) after the last posting. So a bill that slips over the end of a
 *   month keeps its rhythm: usual day 28, February's came on 1 March → the next is 28 March, not
 *   28 April; usual day 1, March's came on 27 February → the next is 1 April.
 * - A cycle's bills are the ones on its statement. The bank closes the statement before the
 *   cycle day: a charge dated the day before (the 9th, cycle day 10) is billed with the NEXT
 *   cycle (real statement: the 9 Oct charges were on the one billed 10 Nov). So a bill expected
 *   on the cycle's last day belongs to the next cycle (electricity "≈ 9 Jan" was held a cycle early).
 * - Every bill is set aside only in the cycle its expected date falls in — never carried into
 *   the next cycle. If it did not post before the cycle ends, that period is closed; the new
 *   cycle only holds the next occurrence on the usual day. (Arnona used to be held a cycle
 *   early "in case it comes before the 10th"; on the real statements that was wrong 4 times
 *   out of 4 — ₪1,500 missing from everyday money for a whole cycle, and then the real charge
 *   landed in the next one anyway.)
 * - Amount = the last charge for subscriptions (ChatGPT, Grok, Bezeq, HOT, Claude, Apple, EV Edge:
 *   a new price repeats), middle of the last 3 for vaad bayit and bills you confirmed, last bill
 *   (arnona), average of the last 3 (water, gas), or for electricity the average of the last bill
 *   and the same bill a year earlier (summer AC / winter heating), when the history reaches that far.
 * - Hairdresser and nails have no fixed rhythm: set aside every cycle until they come.
 * - Only charges seen on the card at least once are set aside (a new subscription starts
 *   being held after its first charge).
 * - Within a cycle, a bill more than 14 days past its expected date is released ("missed");
 *   if it still comes, it's simply charged then.
 *
 * Egor can switch a line off or fix its amount under Budget (overrides).
 * Built from his Cal statements (Nov 2026): arnona / electricity / water every 2 months
 * around the cycle start, gas every 2 months mid-cycle, the rest monthly.
 */
import type { Transaction } from "../types.js";
import { effectiveSpend } from "../utils/transaction.js";
import { roundMoney } from "../utils/format.js";

export type RegularChargeEstimate = "last" | "median" | "average" | "seasonal";

export interface RegularChargeRule {
  id: string;
  name: string;
  /** Tested against "merchant_he merchant_en". */
  pattern: RegExp;
  /** A bill you confirmed from a suggestion: only this exact name on the card (pattern unused). */
  merchant?: string;
  /** Only charges of exactly this amount (BIT / PayBox / Apple). */
  exactAmount?: number;
  /** Ignore smaller charges (e.g. ChatGPT API top-ups, arnona parking fines). */
  minAmount?: number;
  everyMonths: 1 | 2;
  /** Also set aside when expected up to this many days after the cycle ends (bill wanders around the start). */
  earlyWindowDays?: number;
  /** No fixed rhythm (hairdresser, nails): set aside every cycle until it comes. */
  irregular?: boolean;
  /** Start date (YYYY-MM-DD) of the one cycle in which nothing is set aside for this bill. */
  skipCycle?: string;
  /** Start date of the one cycle where two charges are expected — set aside 2× until both post. */
  dupCycle?: string;
  /** Used until there's history, or when you set an amount by hand. */
  defaultAmount: number;
  estimate: RegularChargeEstimate;
}

export interface RegularChargeOverride {
  off?: boolean;
  /** Fixed amount instead of the estimate. */
  amount?: number | null;
  /** A bill you confirmed from a suggestion or made regular yourself (key "custom:<name on the card>"). */
  custom?: { name: string; merchant: string; /** Set aside every cycle until it comes, like nails. */ irregular?: boolean };
  /** Start date of the one cycle you released this bill for ("skip this cycle"); an old date does nothing. */
  skipCycle?: string;
  /** Start date of the one cycle where two charges are expected (e.g. a missed month catching up). */
  dupCycle?: string;
  /** A suggestion you declined — not asked again. */
  dismissed?: boolean;
  /** A name for this bill's charges, shown instead of the bank's wording (e.g. "Barber"). */
  alias?: string;
}

export const CUSTOM_RULE_PREFIX = "custom:";

export function customRuleKey(merchantHe: string): string {
  return `${CUSTOM_RULE_PREFIX}${merchantHe.trim()}`;
}

export type RegularChargeOverrides = Record<string, RegularChargeOverride>;

export interface RegularChargeSettings {
  overrides: RegularChargeOverrides;
  updated_at?: string;
}

export const DEFAULT_REGULAR_CHARGES: readonly RegularChargeRule[] = [
  { id: "vaad", name: "Vaad bayit", pattern: /ועד\s*ה?בית|vaad\s*(ha)?bayit/i, everyMonths: 1, defaultAmount: 454, estimate: "median" },
  { id: "chatgpt", name: "ChatGPT", pattern: /openai|chatgpt/i, minAmount: 250, everyMonths: 1, defaultAmount: 370, estimate: "last" },
  // Was Cursor; the same slot is now Grok (xAI). Old Cursor charges still teach the rhythm; the amount follows the latest bill.
  { id: "cursor", name: "Grok (xAI)", pattern: /cursor|grok|\bx\.?ai\b/i, minAmount: 50, everyMonths: 1, defaultAmount: 185, estimate: "last" },
  { id: "bezeq", name: "Bezeq", pattern: /בזק|bezeq/i, everyMonths: 1, defaultAmount: 160, estimate: "last" },
  { id: "hot", name: "HOT mobile", pattern: /הוט\s*מובייל|hot\s*mobile/i, everyMonths: 1, defaultAmount: 120, estimate: "last" },
  { id: "anthropic", name: "Claude (Anthropic)", pattern: /anthropic/i, everyMonths: 1, defaultAmount: 60, estimate: "last" },
  { id: "apple", name: "Apple", pattern: /apple\.com/i, exactAmount: 39.9, everyMonths: 1, defaultAmount: 39.9, estimate: "last" },
  // The ₪50 monthly subscription only (around the 19th). The ₪175 top-ups of the charging balance and the
  // small charging sessions come and go as you like — they stay everyday spending.
  { id: "evedge", name: "EV Edge (₪50)", pattern: /אי\.?\s*וי\.?\s*אדג|ev\s*edge/i, exactAmount: 50, everyMonths: 1, defaultAmount: 50, estimate: "last" },
  { id: "hairdresser", name: "Hairdresser (BIT ₪120)", pattern: /\bBIT\b/, exactAmount: 120, everyMonths: 1, irregular: true, defaultAmount: 120, estimate: "last" },
  { id: "nails", name: "Nails (PayBox ₪220)", pattern: /paybox|פייבוקס/i, exactAmount: 220, everyMonths: 1, irregular: true, defaultAmount: 220, estimate: "last" },
  { id: "arnona", name: "Arnona", pattern: /עיריית|ארנונה|arnona|municipality/i, minAmount: 300, everyMonths: 2, defaultAmount: 1550, estimate: "last" },
  { id: "electricity", name: "Electricity", pattern: /חברת\s*החשמל|israel\s*electric/i, everyMonths: 2, defaultAmount: 500, estimate: "seasonal" },
  { id: "water", name: "Water", pattern: /מי\s*נתניה|תאגיד\s*המים|water\s*corp/i, everyMonths: 2, defaultAmount: 300, estimate: "average" },
  { id: "gas", name: "Gas", pattern: /סופרגז|אמישראגז|פזגז|דורגז|supergas|amisragas/i, everyMonths: 2, defaultAmount: 330, estimate: "average" },
];

/** The built-in list plus the bills you confirmed from suggestions (switched-off ones included). */
export function allRegularCharges(overrides?: RegularChargeOverrides | null): RegularChargeRule[] {
  const custom: RegularChargeRule[] = [];
  for (const [id, o] of Object.entries(overrides ?? {})) {
    if (!id.startsWith(CUSTOM_RULE_PREFIX) || !o?.custom?.merchant) continue;
    const merchant = o.custom.merchant.trim();
    custom.push({
      id,
      name: o.custom.name || merchant,
      pattern: new RegExp(merchant.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
      merchant,
      everyMonths: 1,
      ...(o.custom.irregular ? { irregular: true } : {}),
      defaultAmount: 0,
      estimate: "median",
    });
  }
  return [...DEFAULT_REGULAR_CHARGES, ...custom];
}

/** Rules in effect: defaults minus the ones switched off, with hand-set amounts applied. */
export function resolveRegularCharges(overrides?: RegularChargeOverrides | null): RegularChargeRule[] {
  return allRegularCharges(overrides).filter((r) => !overrides?.[r.id]?.off).map((r) => {
    const o = overrides?.[r.id];
    const amount = o?.amount;
    let base = r;
    if (o?.skipCycle) base = { ...base, skipCycle: o.skipCycle };
    if (o?.dupCycle) base = { ...base, dupCycle: o.dupCycle };
    return amount != null && amount > 0 ? { ...base, defaultAmount: amount, fixedAmount: true } as RegularChargeRule & { fixedAmount: true } : base;
  });
}

function hasFixedAmount(rule: RegularChargeRule): boolean {
  return (rule as { fixedAmount?: boolean }).fixedAmount === true;
}

/** Notes on a made-up charge for a regular bill (the budget card's day-ahead preview). */
export const PREVIEW_REGULAR_NOTE = "preview_regular:";

export function matchRegularCharge(tx: Transaction, rules: readonly RegularChargeRule[]): RegularChargeRule | null {
  if (tx.notes?.startsWith(PREVIEW_REGULAR_NOTE)) {
    const id = tx.notes.slice(PREVIEW_REGULAR_NOTE.length);
    return rules.find((r) => r.id === id) ?? null;
  }
  // Charges you entered under Budget are merged in as their own rows — never mistake them for a card charge.
  if (tx.notes?.startsWith("fixed_charge:")) return null;
  // What the card was charged, not your share: a split (or fully repaid) bill is still this bill,
  // or it would count as everyday spending while a second one stays set aside.
  const amount = tx.charge_amount;
  if (!(amount > 0)) return null;
  const text = `${tx.merchant_he ?? ""} ${tx.merchant_en ?? ""}`;
  for (const rule of rules) {
    if (rule.merchant != null ? (tx.merchant_he ?? "").trim() !== rule.merchant : !rule.pattern.test(text)) continue;
    if (rule.exactAmount != null && Math.abs(amount - rule.exactAmount) > 0.5) continue;
    if (rule.minAmount != null && amount < rule.minAmount) continue;
    return rule;
  }
  return null;
}

export interface RegularChargeStatus {
  id: string;
  name: string;
  everyMonths: 1 | 2;
  /**
   * posted = came this cycle; due = expected this cycle (set aside); later = next cycle or after;
   * missed = more than 14 days late, released; skipped = you released it for this cycle;
   * unknown = never seen on the card yet.
   */
  state: "posted" | "due" | "later" | "missed" | "skipped" | "unknown";
  /** Real amount when posted, otherwise the estimate. */
  amount: number;
  /** YYYY-MM-DD: when it posted, or the expected date. */
  date: string | null;
  /** True when the expected date already passed (late bill, carried over). */
  late: boolean;
  /** How the amount was worked out, e.g. "average of the last 3". */
  basis: string;
  /** Also entered by hand under Budget — counted there, not set aside here. */
  coveredByBudget?: boolean;
}

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function parse(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}

function addMonths(s: string, months: number): string {
  const d = parse(s);
  const target = new Date(d.getFullYear(), d.getMonth() + months, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(d.getDate(), last));
  return iso(target);
}

export const LATE_RELEASE_DAYS = 14;

/** A charge dated this many days before the cycle day is billed on that cycle's statement. */
export const STATEMENT_LAG_DAYS = 1;

function addDays(s: string, days: number): string {
  const d = parse(s);
  d.setDate(d.getDate() + days);
  return iso(d);
}

function daysApart(a: string, b: string): number {
  return Math.round((parse(b).getTime() - parse(a).getTime()) / 86400000);
}

/** The usual day of the month nearest to one period after the last posting. */
function nextDate(past: { date: string }[], everyMonths: number): string {
  const last = past[past.length - 1].date;
  const days = past.slice(-6).map((p) => Number(p.date.slice(8, 10))).sort((a, b) => a - b);
  const usualDay = days[Math.floor((days.length - 1) / 2)];
  const target = addMonths(last, everyMonths);
  const [y, m] = target.split("-").map(Number);
  let best = "";
  // The target's own month first: it wins a tie.
  for (const shift of [0, -1, 1]) {
    const lastOfMonth = new Date(y, m + shift, 0).getDate();
    const date = iso(new Date(y, m - 1 + shift, Math.min(usualDay, lastOfMonth)));
    if (!best || Math.abs(daysApart(target, date)) < Math.abs(daysApart(target, best))) best = date;
  }
  return best;
}

/** Charges of one bill a few days apart (HOT's two lines) count as one posting. */
function postings(txs: Transaction[]): { date: string; amount: number }[] {
  const out: { date: string; amount: number }[] = [];
  for (const tx of [...txs].sort((a, b) => a.date.localeCompare(b.date))) {
    const date = tx.date.slice(0, 10);
    const last = out[out.length - 1];
    if (last && daysApart(last.date, date) <= 5) last.amount += effectiveSpend(tx);
    else out.push({ date, amount: effectiveSpend(tx) });
  }
  return out.map((p) => ({ date: p.date, amount: roundMoney(p.amount) }));
}

function estimateAmount(rule: RegularChargeRule, postings: { date: string; amount: number }[], expected: string | null) {
  // One you were paid back in full keeps the rhythm but says nothing about the next amount.
  const past = postings.filter((p) => p.amount > 0);
  if (hasFixedAmount(rule)) return { amount: rule.defaultAmount, basis: "your amount" };
  if (!past.length) return { amount: rule.defaultAmount, basis: "usual amount" };
  const last = past[past.length - 1];
  if (rule.estimate === "median") {
    const recent = past.slice(-3).map((p) => p.amount).sort((a, b) => a - b);
    return { amount: Math.round(recent[Math.floor(recent.length / 2)]), basis: recent.length > 2 ? "usual of the last 3" : "last charge" };
  }
  if (rule.estimate === "average") {
    const recent = past.slice(-3);
    return {
      amount: Math.round(recent.reduce((s, p) => s + p.amount, 0) / recent.length),
      basis: recent.length > 1 ? `average of the last ${recent.length}` : "last bill",
    };
  }
  if (rule.estimate === "seasonal" && expected) {
    const yearAgo = past.find((p) => Math.abs(daysApart(p.date, addMonths(expected, -12))) <= 25);
    if (yearAgo && yearAgo !== last) {
      return { amount: Math.round((yearAgo.amount + last.amount) / 2), basis: "last bill and the same bill last year" };
    }
  }
  return { amount: rule.exactAmount ?? Math.round(last.amount), basis: rule.everyMonths === 2 ? "last bill" : "last charge" };
}

/**
 * Where each regular charge stands in the cycle [cycleStart, cycleEnd].
 * `cycleTransactions` = the open cycle's list; `history` = earlier transactions (may overlap).
 */
export function regularChargesForCycle(
  rules: readonly RegularChargeRule[],
  cycleTransactions: Transaction[],
  history: Transaction[] | undefined,
  cycleStart: string,
  cycleEnd: string,
  /** Today (YYYY-MM-DD): bills more than LATE_RELEASE_DAYS past their date are released. */
  today?: string,
): RegularChargeStatus[] {
  const seen = new Set<string>();
  const all: Transaction[] = [];
  for (const list of [history ?? [], cycleTransactions]) {
    // The same row on both lists is one charge; two identical rows on ONE list are two charges.
    // A hold and its posted charge differ only in `notes`: those stay one, as before.
    const copies = new Map<string, number>();
    for (const tx of list) {
      const base = `${tx.date.slice(0, 10)}|${tx.merchant_he}|${tx.charge_amount}`;
      const row = `${base}|${tx.notes ?? ""}`;
      const n = copies.get(row) ?? 0;
      copies.set(row, n + 1);
      const key = `${base}#${n}`;
      if (seen.has(key)) continue;
      seen.add(key);
      all.push(tx);
    }
  }
  const inCycle = new Set(cycleTransactions);
  // Dates this cycle's statement covers: from the day before the cycle starts to the day before it ends.
  const statementStart = addDays(cycleStart, -STATEMENT_LAG_DAYS);
  const statementEnd = addDays(cycleEnd, -STATEMENT_LAG_DAYS);

  return rules.map((rule) => {
    // The first rule that fits owns the charge (Apple ₪39.9 stays with Apple even when another
    // Apple subscription was confirmed as its own bill) — same as the card counts it.
    const mine = all.filter((tx) => matchRegularCharge(tx, rules)?.id === rule.id);
    const posted = mine.filter((tx) => inCycle.has(tx) || (tx.date.slice(0, 10) >= statementStart && tx.date.slice(0, 10) <= statementEnd));
    const base = { id: rule.id, name: rule.name, everyMonths: rule.everyMonths };
    const past = postings(mine.filter((tx) => tx.date.slice(0, 10) < statementStart));
    const dupThisCycle = rule.dupCycle === cycleStart;
    if (posted.length) {
      const charged = roundMoney(posted.reduce((s, tx) => s + effectiveSpend(tx), 0));
      const date = posted.map((tx) => tx.date.slice(0, 10)).sort().pop() ?? null;
      // Two expected this cycle: keep setting aside the remainder until both have posted.
      if (dupThisCycle && rule.skipCycle !== cycleStart) {
        const unit = estimateAmount(rule, past, null).amount;
        const target = roundMoney(unit * 2);
        const left = roundMoney(target - charged);
        if (left > 1) {
          return { ...base, state: "due" as const, amount: left, date, late: false, basis: "second charge this cycle" };
        }
      }
      return { ...base, state: "posted" as const, amount: charged, date, late: false, basis: "charged" };
    }
    // Released by hand for this cycle only: nothing is set aside; if it does come, it is charged (posted above).
    if (rule.skipCycle === cycleStart) {
      const est = estimateAmount(rule, past, null);
      return { ...base, state: "skipped" as const, amount: est.amount, date: null, late: false, basis: est.basis };
    }
    if (rule.irregular) {
      const est = estimateAmount(rule, past, null);
      const amount = dupThisCycle ? roundMoney(est.amount * 2) : est.amount;
      return { ...base, state: "due" as const, amount, date: null, late: false, basis: dupThisCycle ? "two this cycle" : est.basis };
    }
    if (!past.length) {
      // Never on the card yet (e.g. a subscription not started) — nothing to hold until it shows up.
      const est = estimateAmount(rule, past, null);
      return { ...base, state: "unknown" as const, amount: est.amount, date: null, late: false, basis: est.basis };
    }
    let expected = nextDate(past, rule.everyMonths);
    // Not come for a whole extra period before this cycle → stopped (cancelled subscription).
    if (expected < addMonths(statementStart, -rule.everyMonths)) {
      const est = estimateAmount(rule, past, expected);
      return { ...base, state: "unknown" as const, amount: est.amount, date: expected, late: true, basis: est.basis };
    }
    // Previous cycle(s) closed without a charge: do not set aside the missed one(s) from this
    // cycle's budget — roll the schedule forward to the first date on this cycle's statement.
    while (expected < statementStart) {
      expected = addMonths(expected, rule.everyMonths);
    }
    const est = estimateAmount(rule, past, expected);
    // Within this cycle: too late to still be coming — release; if it comes, it's just charged.
    // (Duplicate-this-cycle still holds 2× even when the first date is late — both may still land.)
    if (!dupThisCycle && today && expected < today && daysApart(expected, today) > LATE_RELEASE_DAYS) {
      return { ...base, state: "missed" as const, amount: est.amount, date: expected, late: true, basis: est.basis };
    }
    const dueBy = rule.earlyWindowDays ? addDays(statementEnd, rule.earlyWindowDays) : statementEnd;
    const state = expected <= dueBy || dupThisCycle ? "due" : "later";
    const amount = state === "due" && dupThisCycle ? roundMoney(est.amount * 2) : est.amount;
    return {
      ...base,
      state,
      amount,
      date: expected,
      late: !!(today && expected < today),
      basis: state === "due" && dupThisCycle ? "two this cycle" : est.basis,
    };
  });
}

/**
 * Regular charges you also entered by hand under Budget (e.g. "Vaad bayit" as a recurring charge).
 * The hand-entered one already counts, so these are skipped here — never set aside twice.
 */
export function rulesCoveredByConfigured(
  rules: readonly RegularChargeRule[],
  configured: readonly { name_en: string; name_he?: string }[],
): Set<string> {
  const covered = new Set<string>();
  for (const c of configured) {
    const text = `${c.name_he ?? ""} ${c.name_en ?? ""}`;
    for (const rule of rules) if (rule.pattern.test(text)) covered.add(rule.id);
  }
  return covered;
}
