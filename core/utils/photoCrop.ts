/** Cutting a frame out of a photo: the arithmetic behind dragging and zooming it in that frame. */
export interface PhotoSize {
  width: number;
  height: number;
}

/** What is kept: its centre in photo pixels, its shape (width to height) and the zoom (1 = the largest frame that fits). */
export interface PhotoCrop {
  x: number;
  y: number;
  zoom: number;
  aspect: number;
}

export const MAX_PHOTO_ZOOM = 5;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Size of the kept part, photo pixels. */
export function cropSize(size: PhotoSize, crop: Pick<PhotoCrop, "zoom" | "aspect">): PhotoSize {
  const width = Math.min(size.width, size.height * crop.aspect) / crop.zoom;
  return { width, height: width / crop.aspect };
}

/** Keeps the frame inside the photo, so no empty edge can show. */
export function clampCrop(size: PhotoSize, crop: PhotoCrop): PhotoCrop {
  const zoom = clamp(crop.zoom, 1, MAX_PHOTO_ZOOM);
  const { width, height } = cropSize(size, { ...crop, zoom });
  return {
    ...crop,
    zoom,
    x: clamp(crop.x, width / 2, size.width - width / 2),
    y: clamp(crop.y, height / 2, size.height - height / 2),
  };
}

export function centreCrop(size: PhotoSize, aspect = 1): PhotoCrop {
  return { x: size.width / 2, y: size.height / 2, zoom: 1, aspect };
}

/** The photo follows the finger: dx is a share of the frame's width, dy of its height. */
export function panCrop(size: PhotoSize, crop: PhotoCrop, dx: number, dy: number): PhotoCrop {
  const { width, height } = cropSize(size, crop);
  return clampCrop(size, { ...crop, x: crop.x - dx * width, y: crop.y - dy * height });
}

/** Zooms around a point of the frame (0..1 from its top left), which stays where it is. */
export function zoomCrop(size: PhotoSize, crop: PhotoCrop, zoom: number, fx = 0.5, fy = 0.5): PhotoCrop {
  const next = { ...crop, zoom: clamp(zoom, 1, MAX_PHOTO_ZOOM) };
  const was = cropSize(size, crop);
  const now = cropSize(size, next);
  return clampCrop(size, {
    ...next,
    x: crop.x + (fx - 0.5) * (was.width - now.width),
    y: crop.y + (fy - 0.5) * (was.height - now.height),
  });
}

/** The kept part as drawImage takes it. */
export function cropRect(size: PhotoSize, crop: PhotoCrop): PhotoSize & { left: number; top: number } {
  const { width, height } = cropSize(size, crop);
  return { left: crop.x - width / 2, top: crop.y - height / 2, width, height };
}
