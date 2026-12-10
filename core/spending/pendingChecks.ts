import { effectiveSpend } from "../utils/transaction.js";
import type { Transaction } from "../types.js";

/** One "being received" row (a card hold) next to a real charge of the same shop with a different amount. */
export interface PendingMismatch {
  pending: Transaction;
  real: Transaction;
  /** What the hold adds on top of the real charge: money counted twice until the hold disappears. */
  counted: number;
}

export interface PendingChecks {
  mismatches: PendingMismatch[];
  /** Holds with no real charge after several days: probably a cancelled or forgotten hold. */
  stale: Transaction[];
  /** Total counted twice right now. */
  doubleCounted: number;
}

/** How far apart (days) a hold and its real charge can be and still be the same purchase. */
const WINDOW_DAYS = 3;
/** A hold that is still alone after this many days is worth a look. */
const STALE_DAYS = 5;

/** A row Cal still shows as "being received" (עסקה בקליטה / בתהליך קליטה). */
export function isBeingReceived(tx: Transaction): boolean {
  return /קליטה/.test(`${tx.notes ?? ""} ${tx.transaction_type_he ?? ""}`);
}

function merchantWords(tx: Transaction): Set<string> {
  return new Set(
    `${tx.merchant_he} ${tx.merchant_en ?? ""}`
      .toLowerCase()
      .replace(/["'״׳*.,\-–/()]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 2),
  );
}

function dayMs(date: string): number {
  return Date.parse(date.slice(0, 10));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Finds holds the app still counts next to the real charge. The usual cleanup (reportService.dropPendingDuplicates)
 * only removes a hold when the amounts are equal; a hold of 100 followed by a real 35 stays, so both are counted.
 * `today` is a date (YYYY-MM-DD) used to tell a fresh hold from a stale one.
 */
export function checkPendingCharges(transactions: Transaction[], today: string): PendingChecks {
  const pending = transactions.filter((tx) => isBeingReceived(tx) && effectiveSpend(tx) > 0);
  const real = transactions.filter((tx) => !isBeingReceived(tx) && tx.charge_amount > 0);
  const used = new Set<Transaction>();
  const mismatches: PendingMismatch[] = [];
  const stale: Transaction[] = [];

  for (const p of pending) {
    const words = merchantWords(p);
    const amount = Math.abs(p.amount ?? p.charge_amount);
    let best: Transaction | null = null;
    let bestGap = Infinity;
    for (const c of real) {
      if (used.has(c)) continue;
      if (!([...merchantWords(c)].some((w) => words.has(w)))) continue;
      // Equal amounts are the cleanup's job; the real charge can be a day before the hold date, never long before.
      if (Math.abs(Math.abs(c.amount ?? c.charge_amount) - amount) < 0.01) continue;
      const gap = (dayMs(c.date) - dayMs(p.date)) / 86400000;
      if (gap < -1 || gap > WINDOW_DAYS) continue;
      if (Math.abs(gap) < bestGap) {
        best = c;
        bestGap = Math.abs(gap);
      }
    }
    if (best) {
      used.add(best);
      mismatches.push({ pending: p, real: best, counted: round2(effectiveSpend(p)) });
    } else if ((dayMs(today) - dayMs(p.date)) / 86400000 > STALE_DAYS) {
      stale.push(p);
    }
  }

  mismatches.sort((a, b) => b.pending.date.localeCompare(a.pending.date));
  stale.sort((a, b) => b.date.localeCompare(a.date));
  return { mismatches, stale, doubleCounted: round2(mismatches.reduce((s, m) => s + m.counted, 0)) };
}
