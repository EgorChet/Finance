import assert from "node:assert/strict";
import { test } from "node:test";
import { TRIP_PHOTO_MAX_CHARS, isTripPhoto, withTripPhoto } from "../../core/spending/tripPhotos.js";
import { MAX_PHOTO_ZOOM, centreCrop, clampCrop, cropRect, panCrop, zoomCrop } from "../../core/utils/photoCrop.js";

const jpeg = `data:image/jpeg;base64,/9j/${"A".repeat(40)}==`;
const portrait = { width: 1000, height: 1600 };

test("only a small JPEG data URL is a trip photo", () => {
  assert.equal(isTripPhoto(jpeg), true);
  for (const bad of [undefined, null, 5, "", "https://example.com/a.jpg", "data:image/svg+xml;base64,/9j/AAAA", "data:image/jpeg;base64,AAAA", `${jpeg}" onerror="x`]) {
    assert.equal(isTripPhoto(bad), false, String(bad));
  }
  assert.equal(isTripPhoto(`data:image/jpeg;base64,/9j/${"A".repeat(TRIP_PHOTO_MAX_CHARS)}`), false);
});

test("setting and removing one photo leaves the others", () => {
  const photos = { a: "1", b: "2" };
  assert.deepEqual(withTripPhoto(photos, "a", "3"), { a: "3", b: "2" });
  assert.deepEqual(withTripPhoto(photos, "a", null), { b: "2" });
  assert.deepEqual(withTripPhoto(photos, "zz", null), photos);
  assert.deepEqual(photos, { a: "1", b: "2" });
});

test("a photo starts as its largest centred square", () => {
  assert.deepEqual(cropRect(portrait, centreCrop(portrait)), { left: 0, top: 300, side: 1000 });
  assert.deepEqual(cropRect({ width: 1600, height: 1000 }, centreCrop({ width: 1600, height: 1000 })), { left: 300, top: 0, side: 1000 });
});

test("dragging moves the photo with the finger and stops at its edge", () => {
  const start = centreCrop(portrait);
  // Finger up by a tenth of the frame: the square goes down the photo.
  assert.equal(cropRect(portrait, panCrop(portrait, start, 0, -0.1)).top, 400);
  assert.equal(cropRect(portrait, panCrop(portrait, start, 0, -9)).top, 600);
  assert.equal(cropRect(portrait, panCrop(portrait, start, 0, 9)).top, 0);
  assert.equal(cropRect(portrait, panCrop(portrait, start, 0.5, 0)).left, 0);
});

test("zoom keeps the point under the fingers, and its limits", () => {
  const start = centreCrop(portrait);
  const point = (crop: typeof start, fx: number, fy: number) => {
    const { left, top, side } = cropRect(portrait, crop);
    return [left + fx * side, top + fy * side];
  };
  const zoomed = zoomCrop(portrait, start, 2, 0.25, 0.75);
  assert.equal(cropRect(portrait, zoomed).side, 500);
  assert.deepEqual(point(zoomed, 0.25, 0.75), point(start, 0.25, 0.75));
  assert.equal(zoomCrop(portrait, start, 99).zoom, MAX_PHOTO_ZOOM);
  assert.deepEqual(zoomCrop(portrait, zoomed, 0.1).zoom, 1);
  // Zooming out near an edge: still nothing but photo in the frame.
  const corner = clampCrop(portrait, { x: 0, y: 0, zoom: 4 });
  assert.deepEqual(cropRect(portrait, corner), { left: 0, top: 0, side: 250 });
  assert.deepEqual(cropRect(portrait, zoomCrop(portrait, corner, 1)), { left: 0, top: 0, side: 1000 });
});
