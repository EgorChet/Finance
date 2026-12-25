import {
  isExtraChargeTransaction,
  mergeExtraCharges,
  type ExtraCharge,
} from "../../../core/spending/extraCharges.js";
import type { SpendingReport } from "../types.js";
import { DEFAULT_BILLING_CYCLE_DAY, cycleStartForStatementBilling, rebuildReportSummaries } from "./fixedCharges.js";
import { loadExtraCharges } from "./extraCharges.js";

/** Purchase dates a statement covers in the app's cycles: from the cycle start to the day before billing day. */
export function statementPurchaseWindow(
  billingDate: string,
  cycleDay = DEFAULT_BILLING_CYCLE_DAY,
): { start: string; end: string } {
  const start = cycleStartForStatementBilling(billingDate, cycleDay);
  const [y, m] = billingDate.slice(0, 7).split("-").map(Number);
  const endDate = new Date(Date.UTC(y, m - 1, Math.min(Math.max(cycleDay, 1), 28)));
  endDate.setUTCDate(endDate.getUTCDate() - 1);
  return { start, end: endDate.toISOString().slice(0, 10) };
}

/**
 * Rebuild the second-card rows of one statement from the extra-charges store: drop every such row
 * the report already holds, then add the charges dated inside its cycle. Run on every finalize, so
 * the rows always follow the store (a removed charge disappears, a re-uploaded statement gets them back).
 */
export function withExtraCharges(
  report: SpendingReport,
  charges: ExtraCharge[] = loadExtraCharges(),
): SpendingReport {
  const billingDate = report.metadata.billing_date as string | undefined;
  const hadExtra = report.transactions.some(isExtraChargeTransaction);
  if (!hadExtra && (!charges.length || !billingDate)) return report;
  const base = hadExtra ? report.transactions.filter((tx) => !isExtraChargeTransaction(tx)) : report.transactions;
  let merged = base;
  if (billingDate && /^\d{4}-\d{2}-\d{2}/.test(billingDate)) {
    const { start, end } = statementPurchaseWindow(billingDate);
    merged = mergeExtraCharges(base, charges, start, end);
  }
  if (!hadExtra && merged === base) return report;
  return rebuildReportSummaries({ ...report, transactions: merged });
}
