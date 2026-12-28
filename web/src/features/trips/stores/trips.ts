import { defineStore } from "pinia";
import { ref } from "vue";
import {
  fetchTripPhotos,
  fetchTrips,
  removeTrip as removeTripApi,
  saveTrip as saveTripApi,
  saveTripPhoto as saveTripPhotoApi,
} from "@/shared/api/client";
import { withTripPhoto } from "@core/spending/tripPhotos";
import { sortTrips, type Trip } from "@core/spending/trips";

/**
 * The household's trips, shared by the Trips screen and the charge sheet ("Trips" action).
 * Each change is sent to the server and the list it sends back replaces ours.
 */
export const useTripsStore = defineStore("trips", () => {
  const trips = ref<Trip[]>([]);
  /** Trip id → photo. Loaded apart from the trips: they are much bigger. */
  const photos = ref<Record<string, string>>({});
  const loaded = ref(false);
  let loadedFor = "";
  let photosFor = "";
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

  /** Once per sign-in: a photo changes only through savePhoto. */
  async function loadPhotos(demo: boolean, token: string | undefined): Promise<void> {
    const key = `${demo}:${token ?? ""}`;
    if (photosFor === key) return;
    photosFor = key;
    try {
      const res = await fetchTripPhotos(demo, token);
      if (photosFor === key) photos.value = res.photos ?? {};
    } catch (e) {
      if (photosFor === key) photosFor = "";
      throw e;
    }
  }

  async function savePhoto(id: string, photo: string | null, token: string | undefined): Promise<void> {
    await saveTripPhotoApi(id, photo, token);
    photos.value = withTripPhoto(photos.value, id, photo);
  }

  function invalidate() {
    loaded.value = false;
    loadedFor = "";
    photosFor = "";
  }

  return { trips, photos, loaded, load, loadPhotos, save, savePhoto, remove, invalidate };
});
