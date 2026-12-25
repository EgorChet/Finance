import { defineStore } from "pinia";
import { ref } from "vue";
import { fetchTrips, removeTrip as removeTripApi, saveTrip as saveTripApi } from "@/shared/api/client";
import { sortTrips, type Trip } from "@core/spending/trips";

/**
 * The household's trips, shared by the Trips screen and the charge sheet ("Trips" action).
 * Each change is sent to the server and the list it sends back replaces ours.
 */
export const useTripsStore = defineStore("trips", () => {
  const trips = ref<Trip[]>([]);
  const loaded = ref(false);
  let loadedFor = "";
  let pending: Promise<Trip[]> | null = null;

  async function load(demo: boolean, token: string | undefined, force = false): Promise<Trip[]> {
    const key = `${demo}:${token ?? ""}`;
    if (!force && loaded.value && loadedFor === key) return trips.value;
    if (!force && pending) return pending;
    pending = fetchTrips(demo, token)
      .then((res) => {
        trips.value = sortTrips(res.trips ?? []);
        loaded.value = true;
        loadedFor = key;
        return trips.value;
      })
      .finally(() => {
        pending = null;
      });
    return pending;
  }

  async function save(trip: Trip, token: string | undefined): Promise<Trip[]> {
    const res = await saveTripApi(trip, token);
    trips.value = sortTrips(res.trips ?? []);
    return trips.value;
  }

  async function remove(id: string, token: string | undefined): Promise<Trip[]> {
    const res = await removeTripApi(id, token);
    trips.value = sortTrips(res.trips ?? []);
    return trips.value;
  }

  function invalidate() {
    loaded.value = false;
    loadedFor = "";
  }

  return { trips, loaded, load, save, remove, invalidate };
});
