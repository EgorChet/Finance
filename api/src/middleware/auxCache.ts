import { refreshAdjustmentsCache } from "../services/adjustments.js";
import { refreshExclusionsCache } from "../services/exclusions.js";
import { refreshFixedChargesCache } from "../services/fixedCharges.js";
import { refreshExtraChargesCache } from "../services/extraCharges.js";
import { refreshLivingBudgetCache } from "../services/livingBudget.js";
import { refreshRegularChargesCache } from "../services/regularCharges.js";
import { ensureDailyFallback } from "../utils/fxRates.js";

let lastRefreshAt = 0;
const REFRESH_MS = Number(process.env.AUX_CACHE_REFRESH_MS || 30_000);

let loadedOnce = false;
let refreshing: Promise<void> | null = null;

/**
 * Refresh exclusions / fixed charges / living budget / FX at most once per interval.
 * Requests that arrive during a refresh wait for it. Until everything has been read once a failure is
 * an error: totals without the exclusions or the budget would be wrong. Later, the last good values stay.
 */
export function ensureAuxCachesFresh(): Promise<void> {
  if (lastRefreshAt > 0 && Date.now() - lastRefreshAt < REFRESH_MS) return Promise.resolve();
  refreshing ??= refreshAll().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function refreshAll(): Promise<void> {
  const results = await Promise.allSettled([
    refreshExclusionsCache(),
    refreshAdjustmentsCache(),
    refreshFixedChargesCache(),
    refreshExtraChargesCache(),
    refreshLivingBudgetCache(),
    refreshRegularChargesCache(),
    ensureDailyFallback(),
  ]);
  const failed = results.filter((r) => r.status === "rejected");
  if (failed.length) {
    if (!loadedOnce) throw failed[0]!.reason;
    console.warn("Could not refresh settings, keeping the last ones:", failed[0]!.reason);
  } else {
    loadedOnce = true;
  }
  lastRefreshAt = Date.now();
}

export function invalidateAuxCacheSchedule(): void {
  lastRefreshAt = 0;
}
