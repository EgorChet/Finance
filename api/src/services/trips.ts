import { normalizeTrip, sortTrips, upsertTrip, type Trip } from "../../../core/spending/trips.js";
import { withTripPhoto } from "../../../core/spending/tripPhotos.js";
import { readTripPhotos, readTrips, writeTripPhotos, writeTrips } from "../storage/index.js";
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
    // Its photo goes too, also when an earlier try stopped between the two.
    const { photos } = await readTripPhotos();
    if (id in photos) await writeTripPhotos({ photos: withTripPhoto(photos, id, null) });
    return { removed, trips };
  });
}

export async function loadTripPhotos(): Promise<Record<string, string>> {
  return (await readTripPhotos()).photos;
}

/** Sets a trip's photo, or removes it with null. False when there is no such trip. */
export function saveTripPhoto(id: string, photo: string | null): Promise<boolean> {
  return withLock("trips", async () => {
    if (!(await loadTrips()).some((t) => t.id === id)) return false;
    const { photos } = await readTripPhotos();
    await writeTripPhotos({ photos: withTripPhoto(photos, id, photo) });
    return true;
  });
}
