import type { Transaction } from "../types.js";
import { effectiveSpend } from "../utils/transaction.js";
import { roundMoney } from "../utils/format.js";

/**
 * Subcategories inside Tourism: seven groups, two of them with kinds. One field holds either the kind
 * ("Coffee") or, when the kind is not known, the group itself ("Food"); the group follows from it.
 */
export const TOURISM = "Tourism";

export const TOURISM_GROUPS = [
  { group: "Accommodation", kinds: [] },
  { group: "Transport", kinds: ["Flights", "Trains", "City transport", "Scooters"] },
  { group: "Food", kinds: ["Coffee", "Fast food", "Aperitivo", "Restaurant", "Groceries"] },
  { group: "Shopping", kinds: [] },
  { group: "Connectivity", kinds: [] },
  { group: "Entertainment", kinds: [] },
  { group: "Other", kinds: [] },
] as const satisfies readonly { group: string; kinds: readonly string[] }[];

/** Every value `subcategory_en` accepts: the groups and their kinds. */
export const TOURISM_SUBCATEGORIES: readonly string[] = TOURISM_GROUPS.flatMap((g) => [g.group, ...g.kinds]);

const CANONICAL = new Map(TOURISM_SUBCATEGORIES.map((s) => [s.toLowerCase(), s]));
const GROUP_OF = new Map<string, string>(
  TOURISM_GROUPS.flatMap((g) => [g.group, ...g.kinds].map((s): [string, string] => [s, g.group])),
);

/** The value as the app writes it (any letter case accepted), or null when it is not on the list. */
export function tourismSubcategory(value: string | null | undefined): string | null {
  return CANONICAL.get((value ?? "").trim().toLowerCase()) ?? null;
}

type TourismTx = Pick<Transaction, "charge_amount"> &
  Partial<Pick<Transaction, "category_en" | "subcategory_en" | "effective_amount">>;

/** The charge's subcategory; null outside Tourism (e.g. its category was changed by hand) or when it has none. */
export function txTourismSubcategory(tx: Partial<Pick<Transaction, "category_en" | "subcategory_en">>): string | null {
  return tx.category_en === TOURISM ? tourismSubcategory(tx.subcategory_en) : null;
}

/** The charge's group ("Food" for "Coffee"), or null when it has no subcategory. */
export function txTourismGroup(tx: Partial<Pick<Transaction, "category_en" | "subcategory_en">>): string | null {
  const sub = txTourismSubcategory(tx);
  return sub ? (GROUP_OF.get(sub) ?? null) : null;
}

export interface TourismKindRow {
  /** A kind, or the group's own name for its charges without a kind. */
  kind: string;
  total: number;
  count: number;
}

export interface TourismGroupRow {
  /** null: Tourism charges without a subcategory. */
  group: string | null;
  total: number;
  count: number;
  /** Biggest first; empty when no charge of the group names a kind. */
  kinds: TourismKindRow[];
}

/**
 * Tourism charges by group and kind, biggest first, charges without a subcategory last. The rows add up
 * to the whole of Tourism. Empty when no charge has a subcategory: there is nothing to break down.
 */
export function tourismBreakdown(transactions: TourismTx[]): TourismGroupRow[] {
  const groups = new Map<string | null, { total: number; count: number; kinds: Map<string, { total: number; count: number }> }>();
  for (const tx of transactions) {
    if (tx.category_en !== TOURISM) continue;
    const spend = effectiveSpend(tx);
    const sub = txTourismSubcategory(tx);
    const group = txTourismGroup(tx);
    const row = groups.get(group) ?? { total: 0, count: 0, kinds: new Map() };
    row.total += spend;
    row.count += 1;
    if (sub) {
      const kind = row.kinds.get(sub) ?? { total: 0, count: 0 };
      kind.total += spend;
      kind.count += 1;
      row.kinds.set(sub, kind);
    }
    groups.set(group, row);
  }
  if (![...groups.keys()].some((g) => g !== null)) return [];
  return [...groups.entries()]
    .map(([group, row]) => ({
      group,
      total: roundMoney(row.total),
      count: row.count,
      kinds: [...row.kinds.keys()].every((k) => k === group)
        ? []
        : [...row.kinds.entries()]
            .map(([kind, k]) => ({ kind, total: roundMoney(k.total), count: k.count }))
            .sort((a, b) => b.total - a.total),
    }))
    .sort((a, b) => Number(a.group === null) - Number(b.group === null) || b.total - a.total);
}
