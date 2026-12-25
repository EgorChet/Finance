import { refreshAdjustmentsCache } from "../services/adjustments.js";
import { refreshExclusionsCache } from "../services/exclusions.js";
import { refreshFixedChargesCache } from "../services/fixedCharges.js";
import { refreshExtraChargesCache } from "../services/extraCharges.js";
import { refreshLivingBudgetCache } from "../services/livingBudget.js";
import { refreshRegularChargesCache } from "../services/regularCharges.js";
import { ensureDailyFallback } from "../utils/fxRates.js";

let lastRefreshAt = 0;
const REFRESH_MS = Number(process.env.AUX_CACHE_REFRESH_MS || 30_000);

/** Refresh exclusions / fixed charges / living budget / FX at most once per interval. */
export async function ensureAuxCachesFresh(): Promise<void> {
  const now = Date.now();
  if (lastRefreshAt > 0 && now - lastRefreshAt < REFRESH_MS) return;
  lastRefreshAt = now;
  await Promise.all([
    refreshExclusionsCache(),
    refreshAdjustmentsCache(),
    refreshFixedChargesCache(),
    refreshExtraChargesCache(),
    refreshLivingBudgetCache(),
    refreshRegularChargesCache(),
    ensureDailyFallback(),
  ]);
}

export function invalidateAuxCacheSchedule(): void {
  lastRefreshAt = 0;
}
