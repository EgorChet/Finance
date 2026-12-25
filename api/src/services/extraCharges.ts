import {
  normalizeExtraCharge,
  upsertExtraCharges,
  type ExtraCharge,
} from "../../../core/spending/extraCharges.js";
import { readExtraCharges, writeExtraCharges } from "../storage/index.js";
import { withLock } from "../utils/locks.js";

/**
 * Charges from a second card (no statement import), kept in their own store.
 * Statement uploads, Drive sync and reprocess only write the statements store, so they never touch this list.
 */
let cached: ExtraCharge[] | null = null;

function storedCharges(list: unknown[] | undefined): ExtraCharge[] {
  return (list || []).map((c) => normalizeExtraCharge(c)).filter((c): c is ExtraCharge => typeof c !== "string");
}

export async function refreshExtraChargesCache(): Promise<void> {
  try {
    cached = storedCharges((await readExtraCharges()).charges);
  } catch (e) {
    if (!cached) throw e; // never read yet: totals without these charges would be wrong
    // Keep the last good list; reports simply go on without a refresh.
    console.warn("Extra charges: could not refresh", e);
  }
}

export function loadExtraCharges(): ExtraCharge[] {
  return cached ?? [];
}

/** Signature for the finalize version: any change re-finalizes the stored reports. */
export function extraChargesSignature(): string[] {
  return loadExtraCharges().map((c) => `${c.id}|${c.date}|${c.charge_ils}|${c.status}|${c.category_en}|${c.name_en}|${c.card}|${c.logo ?? ""}`);
}

export function parseExtraChargesBody(body: unknown): ExtraCharge[] | string {
  const list = (body as { charges?: unknown })?.charges;
  if (!Array.isArray(list) || list.length === 0) return "Send { charges: [...] } with at least one charge";
  if (list.length > 200) return "At most 200 charges per request";
  const out: ExtraCharge[] = [];
  const ids = new Set<string>();
  for (const raw of list) {
    const charge = normalizeExtraCharge(raw);
    if (typeof charge === "string") return charge;
    if (ids.has(charge.id)) return `${charge.id}: id appears twice in this request`;
    ids.add(charge.id);
    out.push(charge);
  }
  return out;
}

/** Add or update charges by id. Reads the store fresh, so a stale cache never drops entries. */
export function saveExtraCharges(incoming: ExtraCharge[]): Promise<ReturnType<typeof upsertExtraCharges>> {
  return withLock("extra_charges", async () => {
    const data = await readExtraCharges();
    const existing = storedCharges(data.charges);
    const result = upsertExtraCharges(existing, incoming, new Date().toISOString());
    if (result.added || result.updated) {
      await writeExtraCharges({ charges: result.charges });
    }
    cached = result.charges;
    return result;
  });
}

export function removeExtraCharges(ids: string[]): Promise<{ removed: number; charges: ExtraCharge[] }> {
  return withLock("extra_charges", async () => {
    const data = await readExtraCharges();
    const drop = new Set(ids);
    const all = storedCharges(data.charges);
    const kept = all.filter((c) => !drop.has(c.id));
    const removed = all.length - kept.length;
    if (removed) await writeExtraCharges({ charges: kept });
    cached = kept;
    return { removed, charges: kept };
  });
}
