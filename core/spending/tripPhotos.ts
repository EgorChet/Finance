/**
 * A trip's photo: a small square JPEG the browser cut and re-encoded, so nothing of the original file
 * (place, time, camera) comes along. Kept in its own store (app_state "trip_photos") and read apart from
 * the trips: the trip list stays light, and saving a trip can never erase its photo.
 */
export interface TripPhotosData {
  /** Trip id → data URL. */
  photos: Record<string, string>;
  updated_at?: string | null;
}

/** Side of the stored square, px (the largest place it is shown is 72pt on a 3x phone). */
export const TRIP_PHOTO_SIDE = 320;
/** Longest data URL kept: about 60 KB of JPEG. A usual one is 25–40 thousand characters. */
export const TRIP_PHOTO_MAX_CHARS = 80_000;

const JPEG_RE = /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/;

export function isTripPhoto(value: unknown): value is string {
  return typeof value === "string" && value.length <= TRIP_PHOTO_MAX_CHARS && JPEG_RE.test(value);
}

/** The photos after one is set, or taken away with null. */
export function withTripPhoto(photos: Record<string, string>, id: string, photo: string | null): Record<string, string> {
  const { [id]: _old, ...rest } = photos;
  return photo === null ? rest : { ...rest, [id]: photo };
}
