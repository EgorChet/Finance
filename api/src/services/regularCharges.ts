/** Regular charges settings: which lines are switched off and hand-set amounts (Budget page). */
import {
  CUSTOM_RULE_PREFIX,
  DEFAULT_REGULAR_CHARGES,
  allRegularCharges,
  matchRegularCharge,
  type RegularChargeOverrides,
} from "../../../core/spending/regularCharges.js";
import type { SpendingReport } from "../types.js";
import { readRegularCharges, writeRegularCharges } from "../storage/index.js";

const KNOWN = new Set(DEFAULT_REGULAR_CHARGES.map((r) => r.id));

export function normalizeRegularChargeOverrides(input: unknown): RegularChargeOverrides {
  const out: RegularChargeOverrides = {};
  if (!input || typeof input !== "object") return out;
  for (const [id, raw] of Object.entries(input as Record<string, unknown>)) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as {
      off?: unknown;
      amount?: unknown;
      custom?: unknown;
      dismissed?: unknown;
      alias?: unknown;
      skipCycle?: unknown;
      dupCycle?: unknown;
    };
    const alias = typeof r.alias === "string" && r.alias.trim() ? r.alias.trim().slice(0, 60) : null;
    // The start date of the one cycle this bill is released for; anything else is dropped.
    const skip = typeof r.skipCycle === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.skipCycle) ? r.skipCycle : null;
    // Expect two charges in this one cycle (catch-up); an old date does nothing.
    const dup = typeof r.dupCycle === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.dupCycle) ? r.dupCycle : null;
    if (id.startsWith(CUSTOM_RULE_PREFIX)) {
      // A bill confirmed from a suggestion, or a suggestion declined; the key carries the name on the card.
      const merchant = id.slice(CUSTOM_RULE_PREFIX.length).trim();
      if (!merchant || merchant.length > 120) continue;
      const c = r.custom as { name?: unknown; irregular?: unknown } | undefined;
      if (c && typeof c === "object") {
        const name = typeof c.name === "string" && c.name.trim() ? c.name.trim().slice(0, 80) : merchant;
        const amt = typeof r.amount === "number" && Number.isFinite(r.amount) && r.amount > 0 && r.amount < 100000
          ? Math.round(r.amount * 100) / 100
          : null;
        out[id] = {
          custom: { name, merchant, ...(c.irregular === true ? { irregular: true } : {}) },
          ...(r.off === true ? { off: true } : {}),
          ...(amt != null ? { amount: amt } : {}),
          ...(alias ? { alias } : {}),
          ...(skip ? { skipCycle: skip } : {}),
          ...(dup ? { dupCycle: dup } : {}),
        };
      } else if (r.dismissed === true) {
        out[id] = { dismissed: true };
      }
      continue;
    }
    if (!KNOWN.has(id)) continue;
    const amount = typeof r.amount === "number" && Number.isFinite(r.amount) && r.amount > 0 && r.amount < 100000
      ? Math.round(r.amount * 100) / 100
      : null;
    if (r.off === true || amount != null || alias || skip || dup) {
      out[id] = {
        ...(r.off === true ? { off: true } : {}),
        ...(amount != null ? { amount } : {}),
        ...(alias ? { alias } : {}),
        ...(skip ? { skipCycle: skip } : {}),
        ...(dup ? { dupCycle: dup } : {}),
      };
    }
  }
  return out;
}

export async function loadRegularChargeOverrides(): Promise<RegularChargeOverrides> {
  try {
    const raw = (await readRegularCharges()) as { overrides?: unknown } | null;
    return normalizeRegularChargeOverrides(raw?.overrides);
  } catch {
    return {};
  }
}

export async function saveRegularChargeOverrides(input: unknown): Promise<RegularChargeOverrides> {
  const overrides = normalizeRegularChargeOverrides(input);
  await writeRegularCharges({ overrides, updated_at: new Date().toISOString() });
  cachedOverrides = overrides;
  return overrides;
}

let cachedOverrides: RegularChargeOverrides = {};

/** The names given to bills, as a stable list: part of the finalize version, so stored reports pick a change up. */
export function regularAliasSignature(overrides: RegularChargeOverrides = cachedOverrides): string[] {
  return Object.entries(overrides)
    .filter(([, o]) => o.alias)
    .map(([id, o]) => `${id}|${o.alias}|${o.amount ?? ""}`)
    .sort();
}

export async function refreshRegularChargesCache(): Promise<void> {
  cachedOverrides = await loadRegularChargeOverrides();
}

/** Give the charges of a bill that has a name of its own (e.g. the BIT transfers to a barber) that name. */
export function applyRegularAliases(report: SpendingReport, overrides: RegularChargeOverrides = cachedOverrides): SpendingReport {
  const named = Object.entries(overrides).filter(([, o]) => o.alias);
  if (!named.length) return report;
  const rules = allRegularCharges(overrides).filter((r) => overrides[r.id]?.alias);
  let changed = false;
  const transactions = report.transactions.map((tx) => {
    const rule = matchRegularCharge(tx, rules);
    const alias = rule ? overrides[rule.id]?.alias : undefined;
    if (!alias || tx.display_name === alias) return tx;
    changed = true;
    return { ...tx, display_name: alias };
  });
  return changed ? { ...report, transactions } : report;
}
