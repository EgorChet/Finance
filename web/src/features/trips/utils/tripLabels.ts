import { formatDate, formatIlsWhole, formatTransactionDate } from "@/shared/utils/format";
import type { Trip, TripSummary } from "@core/spending/trips";

/** "24 Dec – 28 Dec 2026", or the one day. */
export function tripDatesLabel(trip: Pick<Trip, "start" | "end">): string {
  if (trip.start === trip.end) return formatTransactionDate(trip.start);
  return `${formatDate(trip.start)} – ${formatTransactionDate(trip.end)}`;
}

/** The trip's sum, with "~" while some shekel amounts are still the bank's estimate. */
export function tripTotalLabel(summary: Pick<TripSummary, "total" | "pending">): string {
  return `${summary.pending ? "~" : ""}${formatIlsWhole(summary.total)}`;
}
