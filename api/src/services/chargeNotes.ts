import {
  chargeNoteKey,
  chargeNotesMap,
  normalizeChargeNoteKey,
  setChargeNote,
  type ChargeNote,
} from "../../../core/spending/chargeNotes.js";
import { readChargeNotes, writeChargeNotes } from "../storage/index.js";

export async function listChargeNotes(): Promise<ChargeNote[]> {
  const data = await readChargeNotes();
  const map = chargeNotesMap(data.entries);
  const updated = new Map((data.entries || []).map((e) => [normalizeChargeNoteKey(e.key), e.updated_at]));
  return [...map.entries()].map(([key, text]) => ({ key, text, updated_at: updated.get(key) }));
}

// One write at a time, so two quick saves never overwrite each other.
let queue: Promise<unknown> = Promise.resolve();

/** Save the note for one charge; empty text removes it. Returns the stored text ("" when removed). */
export function saveChargeNote(key: string, text: unknown): Promise<{ key: string; text: string }> {
  const run = queue.then(async () => {
    const normalized = normalizeChargeNoteKey(key);
    if (!normalized) throw new Error("Invalid charge key");
    const data = await readChargeNotes();
    const next = setChargeNote(data, normalized, text);
    await writeChargeNotes(next);
    return { key: normalized, text: chargeNotesMap(next.entries).get(normalized) ?? "" };
  });
  queue = run.catch(() => undefined);
  return run;
}

/** The note key from a request body: an explicit key, or the charge itself. */
export function chargeNoteKeyFromBody(body: unknown): string | null {
  const b = (body ?? {}) as { key?: unknown; transaction?: { date?: unknown; merchant_he?: unknown; amount?: unknown } };
  if (typeof b.key === "string" && b.key.trim()) return normalizeChargeNoteKey(b.key);
  const tx = b.transaction;
  if (!tx || typeof tx.date !== "string" || typeof tx.merchant_he !== "string" || !Number.isFinite(Number(tx.amount))) {
    return null;
  }
  return normalizeChargeNoteKey(chargeNoteKey({ date: tx.date, merchant_he: tx.merchant_he, amount: Number(tx.amount) }));
}
