/**
 * The owner's own words on one charge ("a cozy cafe near the Colosseum").
 *
 * Notes live in their own store (app_state id "charge_notes"), never inside a statement, so a
 * re-uploaded or synced statement keeps them. They change no amount, so the app shows them where
 * the charge is listed instead of baking them into the reports.
 *
 * The key is date|merchant_he|amount in the purchase currency. Unlike the splits key (which uses the
 * shekel charge), it stays the same when a pending foreign charge posts with its real shekel amount.
 */

export interface ChargeNote {
  key: string;
  text: string;
  updated_at?: string;
}

export interface ChargeNotesData {
  entries: ChargeNote[];
  updated_at?: string | null;
}

export const CHARGE_NOTE_MAX_LENGTH = 200;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function chargeNoteKey(tx: { date: string; merchant_he: string; amount: number }): string {
  return `${String(tx.date).slice(0, 10)}|${String(tx.merchant_he ?? "").trim()}|${Number(tx.amount).toFixed(2)}`;
}

/** A key as the app writes it, or null. */
export function normalizeChargeNoteKey(key: string): string | null {
  const parts = String(key ?? "").split("|");
  if (parts.length < 3) return null;
  const date = parts[0].trim();
  const amount = Number(parts[parts.length - 1]);
  const merchant = parts.slice(1, -1).join("|").trim();
  if (!DATE_RE.test(date) || !merchant || !Number.isFinite(amount)) return null;
  return `${date}|${merchant}|${amount.toFixed(2)}`;
}

/** One line, trimmed, at most CHARGE_NOTE_MAX_LENGTH characters. */
export function cleanChargeNoteText(text: unknown): string {
  const flat = String(text ?? "").replace(/\s+/g, " ").trim();
  return [...flat].slice(0, CHARGE_NOTE_MAX_LENGTH).join("").trim();
}

/** Set (or, with empty text, remove) the note for one key. Returns a new list. */
export function setChargeNote(
  data: ChargeNotesData,
  key: string,
  text: unknown,
  now = new Date().toISOString(),
): ChargeNotesData {
  const normalized = normalizeChargeNoteKey(key);
  if (!normalized) throw new Error("Invalid charge key");
  const clean = cleanChargeNoteText(text);
  const entries = (data.entries || []).filter((e) => normalizeChargeNoteKey(e.key) !== normalized);
  if (clean) entries.push({ key: normalized, text: clean, updated_at: now });
  entries.sort((a, b) => b.key.localeCompare(a.key));
  return { ...data, entries };
}

/** key → text, skipping broken rows. */
export function chargeNotesMap(entries: ChargeNote[] | null | undefined): Map<string, string> {
  const map = new Map<string, string>();
  for (const e of entries || []) {
    const key = normalizeChargeNoteKey(e?.key);
    const text = cleanChargeNoteText(e?.text);
    if (key && text) map.set(key, text);
  }
  return map;
}
