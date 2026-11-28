import { rollupCategory } from "@core/categories";
import { effectiveSpend } from "@core/utils/transaction";
import { transactionInWindow, type PeriodWindow } from "@core/spending/spendingPeriod";
import { merchantDisplayName } from "@/shared/utils/merchantNames";
import type { Transaction } from "@/shared/types";

export interface MerchantShare {
  name: string;
  total: number;
  count: number;
  /** Largest single payment: tells a monthly rent from a one-off. */
  max: number;
}

/**
 * Inside one category of a period: who the money went to, biggest first. The same shop under different spellings
 * is one line (the name shown in the app). Payments below the cut roll into one "Other" line.
 */
export function merchantsInCategory(transactions: Transaction[], window: PeriodWindow, category: string, top = 8): { rows: MerchantShare[]; rest: MerchantShare | null } {
  const map = new Map<string, MerchantShare>();
  for (const tx of transactions) {
    if (!transactionInWindow(tx, window)) continue;
    if (rollupCategory(tx.category_en || "Uncategorized") !== category) continue;
    const amount = effectiveSpend(tx);
    const name = merchantDisplayName(tx);
    const cur = map.get(name) ?? { name, total: 0, count: 0, max: 0 };
    cur.total += amount;
    cur.count += 1;
    cur.max = Math.max(cur.max, amount);
    map.set(name, cur);
  }
  const all = [...map.values()].map((r) => ({ ...r, total: Math.round(r.total * 100) / 100 })).filter((r) => r.total !== 0).sort((a, b) => b.total - a.total);
  const rows = all.slice(0, top);
  const tail = all.slice(top);
  const rest = tail.length ? { name: "", total: Math.round(tail.reduce((s, r) => s + r.total, 0) * 100) / 100, count: tail.reduce((s, r) => s + r.count, 0), max: 0 } : null;
  return { rows, rest };
}
