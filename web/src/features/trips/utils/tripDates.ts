import { formatDate, formatTransactionDate } from "@/shared/utils/format";
import type { Trip } from "@core/spending/trips";

/** "24 Dec – 28 Dec 2026", or the one day. */
export function tripDatesLabel(trip: Pick<Trip, "start" | "end">): string {
  if (trip.start === trip.end) return formatTransactionDate(trip.start);
  return `${formatDate(trip.start)} – ${formatTransactionDate(trip.end)}`;
}
