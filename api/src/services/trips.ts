import { normalizeTrip, sortTrips, upsertTrip, type Trip } from "../../../core/spending/trips.js";
import { readTrips, writeTrips } from "../storage/index.js";
import { withLock } from "../utils/locks.js";

/**
 * Trips (name, dates, charges added or taken out by hand), in their own store.
 * Statement uploads, Drive sync and reprocess never write it. Every change reads the store fresh.
 */
function storedTrips(list: unknown[] | undefined): Trip[] {
  return sortTrips((list || []).map((t) => normalizeTrip(t)).filter((t): t is Trip => typeof t !== "string"));
}

export async function loadTrips(): Promise<Trip[]> {
  return storedTrips((await readTrips()).trips);
}

export function saveTrip(trip: Trip): Promise<Trip[]> {
  return withLock("trips", async () => {
    const trips = upsertTrip(await loadTrips(), trip, new Date().toISOString());
    await writeTrips({ trips });
    return trips;
  });
}

export function removeTrip(id: string): Promise<{ removed: boolean; trips: Trip[] }> {
  return withLock("trips", async () => {
    const all = await loadTrips();
    const trips = all.filter((t) => t.id !== id);
    const removed = trips.length !== all.length;
    if (removed) await writeTrips({ trips });
    return { removed, trips };
  });
}
