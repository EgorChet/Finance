/** Cutting a square out of a photo: the arithmetic behind dragging and zooming it in a square frame. */
export interface PhotoSize {
  width: number;
  height: number;
}

/** The square that is kept: its centre in photo pixels, and the zoom (1 = the largest square that fits). */
export interface PhotoCrop {
  x: number;
  y: number;
  zoom: number;
}

export const MAX_PHOTO_ZOOM = 5;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Side of the kept square, photo pixels. */
export function cropSide(size: PhotoSize, crop: PhotoCrop): number {
  return Math.min(size.width, size.height) / crop.zoom;
}

/** Keeps the square inside the photo, so no empty edge can show. */
export function clampCrop(size: PhotoSize, crop: PhotoCrop): PhotoCrop {
  const zoom = clamp(crop.zoom, 1, MAX_PHOTO_ZOOM);
  const half = cropSide(size, { ...crop, zoom }) / 2;
  return { zoom, x: clamp(crop.x, half, size.width - half), y: clamp(crop.y, half, size.height - half) };
}

export function centreCrop(size: PhotoSize): PhotoCrop {
  return { x: size.width / 2, y: size.height / 2, zoom: 1 };
}

/** The photo follows the finger: dx and dy are shares of the frame's side. */
export function panCrop(size: PhotoSize, crop: PhotoCrop, dx: number, dy: number): PhotoCrop {
  const side = cropSide(size, crop);
  return clampCrop(size, { ...crop, x: crop.x - dx * side, y: crop.y - dy * side });
}

/** Zooms around a point of the frame (0..1 from its top left), which stays where it is. */
export function zoomCrop(size: PhotoSize, crop: PhotoCrop, zoom: number, fx = 0.5, fy = 0.5): PhotoCrop {
  const next = clamp(zoom, 1, MAX_PHOTO_ZOOM);
  const shift = cropSide(size, crop) - cropSide(size, { ...crop, zoom: next });
  return clampCrop(size, { zoom: next, x: crop.x + (fx - 0.5) * shift, y: crop.y + (fy - 0.5) * shift });
}

/** The kept square as drawImage takes it. */
export function cropRect(size: PhotoSize, crop: PhotoCrop): { left: number; top: number; side: number } {
  const side = cropSide(size, crop);
  return { left: crop.x - side / 2, top: crop.y - side / 2, side };
}
