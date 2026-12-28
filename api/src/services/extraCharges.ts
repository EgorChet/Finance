import {
  completeExtraCharge,
  storedExtraCharge,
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
  return (list || []).map((c) => storedExtraCharge(c)).filter((c): c is ExtraCharge => c !== null);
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

/** Bump when extraChargeTransaction builds the row differently, so stored reports get the new rows. */
const ROW_VERSION = 2; // 2: no card after the name

/** Signature for the finalize version: any change re-finalizes the stored reports. */
export function extraChargesSignature(): string[] {
  return loadExtraCharges().map((c) => `${ROW_VERSION}|${c.id}|${c.date}|${c.charge_ils}|${c.status}|${c.category_en}|${c.name_en}|${c.card}|${c.subcategory_en ?? ""}`);
}

/** The charges of a request, each with its own id. The fields are checked on save, against the stored charge. */
export function parseExtraChargesBody(body: unknown): { id: string }[] | string {
  const list = (body as { charges?: unknown })?.charges;
  if (!Array.isArray(list) || list.length === 0) return "Send { charges: [...] } with at least one charge";
  if (list.length > 200) return "At most 200 charges per request";
  const out: { id: string }[] = [];
  const ids = new Set<string>();
  for (const raw of list) {
    const id = typeof raw?.id === "string" ? raw.id.trim() : "";
    if (!id) return "Each charge must be an object with an id";
    if (ids.has(id)) return `${id}: id appears twice in this request`;
    ids.add(id);
    out.push({ ...raw, id });
  }
  return out;
}

/**
 * Add or update charges by id. Reads the store fresh, so a stale cache never drops entries.
 * Returns an error message, with nothing saved, when any of them is not valid.
 */
export function saveExtraCharges(incoming: { id: string }[]): Promise<ReturnType<typeof upsertExtraCharges> | string> {
  return withLock("extra_charges", async () => {
    const data = await readExtraCharges();
    const existing = storedCharges(data.charges);
    const byId = new Map(existing.map((c) => [c.id, c]));
    const complete: ExtraCharge[] = [];
    for (const raw of incoming) {
      const charge = completeExtraCharge(raw, byId.get(raw.id));
      if (typeof charge === "string") {
        return byId.has(raw.id) ? charge : `${charge} (no charge with this id yet: send all its fields)`;
      }
      complete.push(charge);
    }
    const result = upsertExtraCharges(existing, complete, new Date().toISOString());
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
