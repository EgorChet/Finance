import type { Transaction } from "../types.js";
import { TOURISM, TOURISM_SUBCATEGORIES, tourismSubcategory } from "./tourism.js";

/**
 * Charges from a second card that has no statement import (e.g. a trip paid with another bank's card).
 * They live in their own store (app_state "extra_charges"), never inside a Leumi statement, and are
 * only merged into the transaction lists when a report or the open cycle is built. So a new Leumi
 * upload, a Drive sync or a reprocess can never remove them.
 *
 * - `id` is chosen by whoever adds the charge and is stable: card|date|merchant|amount|currency|n
 *   (n tells apart two real charges with the same shop, day and amount). Sending the same charge
 *   twice updates it instead of adding a copy. An update may hold only the id and what changes.
 * - A pending charge (status "pending") has an estimated ILS amount; when the bank posts it, the
 *   same id is updated with the real ILS amount and status "posted".
 */
export interface ExtraCharge {
  id: string;
  /** Short card label, e.g. "XC", or "CASH" for cash. Part of `merchant_he` and so of the keys, not of the shown name. */
  card: string;
  /** Purchase date, YYYY-MM-DD. */
  date: string;
  /** Merchant as the bank shows it. */
  merchant: string;
  /** Display name (English). */
  name_en: string;
  /** Amount in the purchase currency. */
  amount: number;
  /** ISO currency of `amount` ("ILS", "EUR", …). */
  currency: string;
  /** What it costs in shekels: the bank's estimate while pending, the posted amount after. */
  charge_ils: number;
  status: "pending" | "posted";
  category_en: string;
  /** Only with category_en "Tourism": one of TOURISM_SUBCATEGORIES. */
  subcategory_en?: string;
  added_at?: string;
  updated_at?: string;
}

export interface ExtraChargesData {
  charges: ExtraCharge[];
  updated_at?: string | null;
}

export const EXTRA_CHARGE_NOTE = "extra_charge:";

/** A transaction row made from an extra charge carries its id in `notes`. */
export function extraChargeId(tx: { notes?: string | null }): string | null {
  return tx.notes?.startsWith(EXTRA_CHARGE_NOTE) ? tx.notes.slice(EXTRA_CHARGE_NOTE.length) : null;
}

export function isExtraChargeTransaction(tx: { notes?: string | null }): boolean {
  return extraChargeId(tx) !== null;
}

/** Card value for purchases paid in cash. */
export const CASH_CARD = "CASH";

/** The card of a charge from this store, as it was sent; null for every other charge. */
export function extraChargeCard(tx: Pick<Transaction, "notes" | "transaction_type_he">): string | null {
  return isExtraChargeTransaction(tx) ? tx.transaction_type_he.trim() : null;
}

/** Paid in cash: card "CASH" in any letter case. */
export function isCashCharge(tx: Pick<Transaction, "notes" | "transaction_type_he">): boolean {
  return extraChargeCard(tx)?.toUpperCase() === CASH_CARD;
}

/** Row prefix of a second-card charge: "XC · TRAIN CO". */
const CARD_PREFIX_RE = /^(.{1,20}?) · /;

/**
 * A second-card charge's name without the card in brackets ("Train Co (XC)" → "Train Co"): the row's
 * colour tells the card. Names saved earlier (splits, exclusions) still carry it. Other names stay as they are.
 */
export function withoutCardTag(name: string, merchantHe: string | null | undefined): string {
  const card = CARD_PREFIX_RE.exec(merchantHe ?? "")?.[1];
  const tag = card ? `(${card})` : "";
  return tag && name.trimEnd().endsWith(tag) ? name.trimEnd().slice(0, -tag.length).trim() || name : name;
}

/**
 * The transaction row for one extra charge. `merchant_he` starts with the card, so the keys that
 * exclusions and splits use (date|merchant_he|amount) can never equal a Leumi row's key.
 */
export function extraChargeTransaction(charge: ExtraCharge): Transaction {
  const currency = charge.currency.toUpperCase();
  const merchant_he = `${charge.card} · ${charge.merchant}`;
  const name = withoutCardTag((charge.name_en || charge.merchant).trim(), merchant_he);
  const tx: Transaction = {
    date: charge.date,
    merchant_he,
    merchant_en: name,
    // Shown as is, also when it looks like a known brand.
    display_name: name,
    amount: charge.amount,
    charge_amount: charge.charge_ils,
    transaction_type_he: charge.card,
    category_he: null,
    category_en: charge.category_en,
    notes: `${EXTRA_CHARGE_NOTE}${charge.id}`,
    merchant_known: true,
    original_currency: currency === "ILS" ? null : currency,
    charge_estimated: charge.status === "pending",
  };
  if (charge.subcategory_en) tx.subcategory_en = charge.subcategory_en;
  return tx;
}

function merchantWords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/["'״׳*.,\-–/()&]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 3),
  );
}

function dayDiff(a: string, b: string): number {
  return Math.abs(Date.parse(a.slice(0, 10)) - Date.parse(b.slice(0, 10))) / 86400000;
}

/**
 * True when a statement row is this same purchase: within a day, same shop (a shared name word),
 * and the same shekel amount, or the same amount in the same foreign currency. Guards against
 * counting a charge twice if this card's purchases ever appear in an imported statement.
 */
export function statementRowMatchesExtraCharge(tx: Transaction, charge: ExtraCharge): boolean {
  if (isExtraChargeTransaction(tx)) return false;
  if (dayDiff(tx.date, charge.date) > 1) return false;
  // A refund is not the purchase it refunds.
  if (tx.charge_amount < 0 !== charge.charge_ils < 0) return false;
  const words = merchantWords(charge.merchant);
  const txWords = merchantWords(`${tx.merchant_he} ${tx.merchant_en ?? ""}`);
  if (![...words].some((w) => txWords.has(w))) return false;
  const currency = charge.currency.toUpperCase();
  const sameIls = Math.abs(Math.abs(tx.charge_amount) - Math.abs(charge.charge_ils)) < 0.01;
  const sameForeign =
    currency !== "ILS" &&
    (tx.original_currency ?? "").toUpperCase() === currency &&
    Math.abs(Math.abs(tx.amount) - Math.abs(charge.amount)) < 0.01;
  return sameIls || sameForeign;
}

/**
 * Add the extra charges dated from `fromIso` to `toIso` (both inclusive, `toIso` optional) to a
 * transaction list. A charge already on the list (same id) or matched by a statement row is skipped;
 * each statement row stands in for at most one charge.
 */
export function mergeExtraCharges<T extends Transaction>(
  transactions: T[],
  charges: ExtraCharge[] | null | undefined,
  fromIso: string,
  toIso?: string | null,
): T[] {
  if (!charges?.length) return transactions;
  const present = new Set(transactions.map(extraChargeId).filter((id): id is string => !!id));
  const used = new Set<Transaction>();
  const added: T[] = [];
  for (const charge of charges) {
    const day = charge.date.slice(0, 10);
    if (day < fromIso.slice(0, 10)) continue;
    if (toIso && day > toIso.slice(0, 10)) continue;
    if (present.has(charge.id)) continue;
    const match = transactions.find((tx) => !used.has(tx) && statementRowMatchesExtraCharge(tx, charge));
    if (match) {
      used.add(match);
      continue;
    }
    present.add(charge.id);
    added.push(extraChargeTransaction(charge) as T);
  }
  if (!added.length) return transactions;
  return [...transactions, ...added].sort((a, b) => b.date.localeCompare(a.date));
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY_RE = /^[A-Z]{3}$/;

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Clean one charge as sent to the API; returns an error message instead when it can't be stored. */
export function normalizeExtraCharge(raw: unknown): ExtraCharge | string {
  if (!raw || typeof raw !== "object") return "Each charge must be an object";
  const r = raw as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const id = str(r.id);
  const card = str(r.card);
  const date = str(r.date).slice(0, 10);
  const merchant = str(r.merchant);
  const name_en = str(r.name_en) || merchant;
  const currency = str(r.currency).toUpperCase() || "ILS";
  const category_en = str(r.category_en);
  const amount = Number(r.amount);
  const charge_ils = Number(r.charge_ils);
  const status = r.status === "posted" ? "posted" : r.status === "pending" ? "pending" : null;
  const subcategoryRaw = str(r.subcategory_en);
  const subcategory_en = tourismSubcategory(subcategoryRaw);
  if (!id || id.length > 200) return "Each charge needs an id (at most 200 characters)";
  if (!card || card.length > 20) return `${id}: card label is required (at most 20 characters)`;
  if (!DATE_RE.test(date)) return `${id}: date must be YYYY-MM-DD`;
  if (!merchant) return `${id}: merchant is required`;
  if (!CURRENCY_RE.test(currency)) return `${id}: currency must be a 3-letter code`;
  if (!Number.isFinite(amount) || amount === 0) return `${id}: amount must be a non-zero number`;
  if (!Number.isFinite(charge_ils) || charge_ils === 0) return `${id}: charge_ils must be a non-zero number`;
  if (!status) return `${id}: status must be "pending" or "posted"`;
  if (!category_en) return `${id}: category_en is required`;
  if (r.subcategory_en != null && typeof r.subcategory_en !== "string") return `${id}: subcategory_en must be text`;
  if (subcategoryRaw && !subcategory_en) return `${id}: subcategory_en must be one of: ${TOURISM_SUBCATEGORIES.join(", ")}`;
  if (subcategory_en && category_en !== TOURISM) return `${id}: subcategory_en goes only with category_en "${TOURISM}"`;
  const out: ExtraCharge = {
    id,
    card,
    date,
    merchant,
    name_en,
    amount: roundMoney(amount),
    currency,
    charge_ils: roundMoney(charge_ils),
    status,
    category_en,
  };
  if (subcategory_en) out.subcategory_en = subcategory_en;
  if (typeof r.added_at === "string") out.added_at = r.added_at;
  if (typeof r.updated_at === "string") out.updated_at = r.updated_at;
  return out;
}

/**
 * A charge read back from the store. A subcategory that is no longer on the list is dropped, never the
 * charge itself: losing it would change the totals.
 */
export function storedExtraCharge(raw: unknown): ExtraCharge | null {
  const charge = normalizeExtraCharge(raw);
  if (typeof charge !== "string") return charge;
  if (!raw || typeof raw !== "object") return null;
  const plain = normalizeExtraCharge({ ...raw, subcategory_en: undefined });
  return typeof plain === "string" ? null : plain;
}

/**
 * One charge from a request, completed from the stored one with the same id: a field that is left out
 * keeps its stored value, so an update can be just { id, subcategory_en }, and a charge that posts
 * keeps its subcategory. An empty subcategory_en removes it.
 */
export function completeExtraCharge(raw: unknown, stored: ExtraCharge | undefined): ExtraCharge | string {
  if (!stored || !raw || typeof raw !== "object") return normalizeExtraCharge(raw);
  const merged: Record<string, unknown> = { ...stored, ...raw };
  // Moved to another category: the old subcategory does not go along.
  if (!("subcategory_en" in raw) && merged.category_en !== TOURISM) delete merged.subcategory_en;
  return normalizeExtraCharge(merged);
}

/** Insert or update by id. Returns the new list and how many were added vs updated. */
export function upsertExtraCharges(
  existing: ExtraCharge[],
  incoming: ExtraCharge[],
  nowIso: string,
): { charges: ExtraCharge[]; added: number; updated: number; unchanged: number } {
  const byId = new Map(existing.map((c) => [c.id, c]));
  let added = 0;
  let updated = 0;
  let unchanged = 0;
  for (const next of incoming) {
    const prev = byId.get(next.id);
    if (!prev) {
      byId.set(next.id, { ...next, added_at: nowIso, updated_at: nowIso });
      added += 1;
      continue;
    }
    const { added_at: _a, updated_at: _u, ...prevCore } = prev;
    const { added_at: _a2, updated_at: _u2, ...nextCore } = next;
    if (JSON.stringify(prevCore) === JSON.stringify(nextCore)) {
      unchanged += 1;
      continue;
    }
    byId.set(next.id, { ...next, added_at: prev.added_at ?? nowIso, updated_at: nowIso });
    updated += 1;
  }
  const charges = [...byId.values()].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  return { charges, added, updated, unchanged };
}
