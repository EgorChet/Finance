import type { Transaction } from "../types.js";
import { rollupCategory } from "../categories.js";
import { effectiveSpend } from "../utils/transaction.js";
import { roundMoney } from "../utils/format.js";
import { isConfiguredChargeTransaction } from "../household/householdBudget.js";
import { extraChargeId, isExtraChargeTransaction } from "./extraCharges.js";
import { TOURISM, txTourismGroup, txTourismSubcategory } from "./tourism.js";

/**
 * A trip: a name and the days away. Its charges come from any card:
 * - on their own: charges from a second card dated inside the trip, and statement charges dated
 *   inside it that are in Tourism or in a foreign currency (bills, subscriptions and configured
 *   charges are left out, they would be paid at home too);
 * - by hand: `include` adds a charge from any day (a flight or a hotel paid weeks before),
 *   `exclude` takes one out.
 * Trips live in their own store (app_state "trips"), so statement imports never touch them.
 */
export interface Trip {
  id: string;
  name: string;
  /** First day away, YYYY-MM-DD. */
  start: string;
  /** Last day away, YYYY-MM-DD (inclusive). */
  end: string;
  /** Charges added by hand (keys from tripTxKey). */
  include: string[];
  /** Charges taken out by hand (keys from tripTxKey). */
  exclude: string[];
  created_at?: string;
  updated_at?: string;
}

export interface TripsData {
  trips: Trip[];
  updated_at?: string | null;
}

type TripTx = Pick<
  Transaction,
  "date" | "merchant_he" | "charge_amount" | "notes" | "category_en" | "original_currency"
> &
  Partial<Pick<Transaction, "category_override" | "subcategory_en" | "amount" | "reimbursement" | "effective_amount" | "charge_estimated">>;

/**
 * Stable key for one charge. A second-card charge keeps its id when it posts (its shekel amount
 * changes then); a statement charge uses the same key as exclusions and splits.
 */
export function tripTxKey(tx: Pick<Transaction, "date" | "merchant_he" | "charge_amount" | "notes">): string {
  const extra = extraChargeId(tx);
  if (extra) return `extra:${extra}`;
  return `${tx.date}|${tx.merchant_he}|${tx.charge_amount.toFixed(2)}`;
}

function txCategory(tx: TripTx): string {
  return tx.category_override || tx.category_en || "Uncategorized";
}

function isForeign(tx: TripTx): boolean {
  const currency = (tx.original_currency ?? "").trim().toUpperCase();
  return !!currency && currency !== "ILS";
}

/** True when the trip takes this charge on its own (no hand edit). */
export function autoInTrip(tx: TripTx, trip: Pick<Trip, "start" | "end">): boolean {
  const day = tx.date.slice(0, 10);
  if (day < trip.start || day > trip.end) return false;
  if (isExtraChargeTransaction(tx)) return true;
  if (isConfiguredChargeTransaction(tx as Transaction)) return false;
  const category = rollupCategory(txCategory(tx));
  if (category === "Subscriptions") return false;
  return category === "Tourism" || isForeign(tx);
}

export function inTrip(tx: TripTx, trip: Trip): boolean {
  const key = tripTxKey(tx);
  if (trip.exclude.includes(key)) return false;
  if (trip.include.includes(key)) return true;
  return autoInTrip(tx, trip);
}

/** The trip's charges, newest first. */
export function tripTransactions<T extends TripTx>(trip: Trip, transactions: T[]): T[] {
  return transactions.filter((tx) => inTrip(tx, trip)).sort((a, b) => b.date.localeCompare(a.date));
}

export interface TripSummary {
  total: number;
  count: number;
  /** Charges whose shekel amount is still the bank's estimate. */
  pending: number;
}

export function tripSummary(trip: Trip, transactions: TripTx[]): TripSummary {
  const list = transactions.filter((tx) => inTrip(tx, trip));
  return {
    total: spendOf(list),
    count: list.length,
    pending: list.filter((tx) => tx.charge_estimated).length,
  };
}

function spendOf(list: TripTx[]): number {
  return roundMoney(list.reduce((sum, tx) => sum + effectiveSpend(tx as Transaction), 0));
}

export interface TripKindRow<T> {
  /** A travel kind ("Coffee"), or the group's own name for its charges without a kind. */
  kind: string;
  total: number;
  count: number;
  transactions: T[];
}

export interface TripGroupRow<T> {
  key: string;
  category: string;
  /** Travel group ("Food"); null for a plain category and for Tourism charges without a subcategory. */
  group: string | null;
  total: number;
  count: number;
  transactions: T[];
  /** Biggest first; empty when there is nothing to choose between (one kind, or none named). */
  kinds: TripKindRow<T>[];
}

/**
 * What a trip's money went on, biggest first. Nearly everything in a trip is Tourism, so its groups stand
 * on the first level next to the other categories; Tourism charges without a subcategory come last when
 * others have one. A category that is also a travel group ("Transport") joins that group's row.
 * Every charge given is in exactly one row, so the rows add up to the trip's total.
 */
export function tripBreakdown<T extends TripTx>(tripCharges: T[]): TripGroupRow<T>[] {
  const travelGroups = new Set(tripCharges.map(txTourismGroup).filter((g): g is string => g !== null));
  const rows = new Map<string, { category: string; group: string | null; transactions: T[] }>();
  for (const tx of tripCharges) {
    const category = rollupCategory(txCategory(tx));
    const group = txTourismGroup(tx) ?? (travelGroups.has(category) ? category : null);
    const key = group ? `travel:${group}` : `category:${category}`;
    const row = rows.get(key) ?? { category: group ? TOURISM : category, group, transactions: [] };
    row.transactions.push(tx);
    rows.set(key, row);
  }
  const unsorted = (row: { category: string; group: string | null }) =>
    travelGroups.size > 0 && row.category === TOURISM && row.group === null;
  return [...rows.entries()]
    .map(([key, row]) => ({
      key,
      ...row,
      total: spendOf(row.transactions),
      count: row.transactions.length,
      kinds: row.group ? kindRows(row.group, row.transactions) : [],
    }))
    .sort((a, b) => Number(unsorted(a)) - Number(unsorted(b)) || b.total - a.total);
}

function kindRows<T extends TripTx>(group: string, transactions: T[]): TripKindRow<T>[] {
  const kinds = new Map<string, T[]>();
  for (const tx of transactions) {
    const kind = txTourismSubcategory(tx) ?? group;
    kinds.set(kind, [...(kinds.get(kind) ?? []), tx]);
  }
  if (kinds.size < 2) return [];
  return [...kinds.entries()]
    .map(([kind, list]) => ({ kind, total: spendOf(list), count: list.length, transactions: list }))
    .sort((a, b) => b.total - a.total);
}

/** Trips that hold this charge (on their own or by hand). */
export function tripsWithTransaction(tx: TripTx, trips: Trip[]): Trip[] {
  return trips.filter((trip) => inTrip(tx, trip));
}

/** The trip after the charge is put in (or taken out) by hand. */
export function setTripMembership(trip: Trip, tx: TripTx, member: boolean): Trip {
  const key = tripTxKey(tx);
  const include = trip.include.filter((k) => k !== key);
  const exclude = trip.exclude.filter((k) => k !== key);
  const auto = autoInTrip(tx, trip);
  if (member && !auto) include.push(key);
  if (!member && auto) exclude.push(key);
  return { ...trip, include, exclude };
}

/** Newest trip first. */
export function sortTrips(trips: Trip[]): Trip[] {
  return [...trips].sort((a, b) => b.start.localeCompare(a.start) || a.name.localeCompare(b.name));
}

/** Trips closest to a day first (0 while it is inside the trip): a flight is usually bought for the nearest one. */
export function tripsByDistance(trips: Trip[], date: string): Trip[] {
  const day = Date.parse(date.slice(0, 10));
  const away = (trip: Trip) => Math.max(0, Date.parse(trip.start) - day, day - Date.parse(trip.end));
  return sortTrips(trips).sort((a, b) => away(a) - away(b));
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_KEYS = 2000;

function keyList(raw: unknown): string[] | null {
  if (raw == null) return [];
  if (!Array.isArray(raw)) return null;
  const out: string[] = [];
  for (const k of raw) {
    if (typeof k !== "string" || !k.trim() || k.length > 300) return null;
    if (!out.includes(k)) out.push(k);
  }
  return out.length > MAX_KEYS ? null : out;
}

/** Clean one trip as sent to the API; returns an error message instead when it can't be stored. */
export function normalizeTrip(raw: unknown): Trip | string {
  if (!raw || typeof raw !== "object") return "Send { trip: {...} }";
  const r = raw as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const id = str(r.id);
  const name = str(r.name);
  const start = str(r.start).slice(0, 10);
  const end = str(r.end).slice(0, 10);
  if (!ID_RE.test(id)) return "Trip id: letters, digits, - or _ (at most 64)";
  if (!name || name.length > 80) return "Trip name is required (at most 80 characters)";
  if (!DATE_RE.test(start) || !DATE_RE.test(end)) return "Trip dates must be YYYY-MM-DD";
  if (end < start) return "The trip ends before it starts";
  const include = keyList(r.include);
  const exclude = keyList(r.exclude);
  if (!include || !exclude) return `include and exclude must be lists of charge keys (at most ${MAX_KEYS})`;
  const out: Trip = { id, name, start, end, include, exclude };
  if (typeof r.created_at === "string") out.created_at = r.created_at;
  if (typeof r.updated_at === "string") out.updated_at = r.updated_at;
  return out;
}

/** Insert or replace a trip by id. */
export function upsertTrip(trips: Trip[], trip: Trip, nowIso: string): Trip[] {
  const prev = trips.find((t) => t.id === trip.id);
  const next: Trip = { ...trip, created_at: prev?.created_at ?? trip.created_at ?? nowIso, updated_at: nowIso };
  return sortTrips([...trips.filter((t) => t.id !== trip.id), next]);
}

/** A new trip id (unique enough for one household). */
export function newTripId(now = Date.now()): string {
  return `trip-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}
