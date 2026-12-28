<template>
  <!-- A trip's photo in its form: choose, place it in the card's frame, change or remove. Saved with the form. -->
  <div class="sheet-field" role="group" :aria-label="t('Photo')">
    <span class="sheet-field__label">{{ t("Photo") }}</span>

    <template v-if="source">
      <div
        ref="frame"
        class="trip-crop"
        tabindex="0"
        role="group"
        :aria-label="t('Photo position: arrow keys move it')"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerEnd"
        @pointercancel="onPointerEnd"
        @keydown="onKeydown"
      >
        <img ref="image" :src="source" :style="imageStyle" alt="" draggable="false" @load="onLoad" @error="onError" />
      </div>
      <label class="trip-crop-zoom">
        <span>{{ t("Zoom") }}</span>
        <input type="range" min="1" :max="MAX_PHOTO_ZOOM" step="0.01" :value="crop?.zoom ?? 1" :disabled="!crop" @input="onZoom" />
      </label>
      <p class="sheet-field__hint trip-photo-hint">{{ t("Drag the photo, zoom with two fingers or the slider. The frame is the trip's card, the circle is the picture inside the trip.") }}</p>
    </template>

    <div class="trip-photo-row">
      <TripAvatar v-if="!source" :photo="removed ? undefined : photo" large />
      <button type="button" class="btn btn-edit trip-photo-btn" @click="picker?.click()">
        {{ source || (photo && !removed) ? t("Another photo") : t("Choose a photo") }}
      </button>
      <button v-if="source || removed" type="button" class="btn btn-ghost trip-photo-btn" @click="undo">{{ t("Undo") }}</button>
      <button v-else-if="photo" type="button" class="btn btn-ghost trip-photo-btn" @click="removed = true">{{ t("Remove photo") }}</button>
      <input ref="picker" type="file" accept="image/*" hidden @change="onPick" />
    </div>
    <p v-if="error" class="sheet-editor__error" role="alert">{{ error }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref } from "vue";
import { t } from "@/shared/i18n";
import { TRIP_PHOTO_ASPECT, TRIP_PHOTO_MAX_CHARS, TRIP_PHOTO_WIDTH } from "@core/spending/tripPhotos";
import { MAX_PHOTO_ZOOM, centreCrop, cropRect, panCrop, zoomCrop, type PhotoCrop, type PhotoSize } from "@core/utils/photoCrop";
import TripAvatar from "./TripAvatar.vue";

/** `photo` is the one already saved. */
defineProps<{ photo?: string }>();

const picker = ref<HTMLInputElement | null>(null);
const frame = ref<HTMLElement | null>(null);
const image = ref<HTMLImageElement | null>(null);
/** The chosen file, shown from the phone's memory: it is never sent anywhere. */
const source = ref("");
const removed = ref(false);
const error = ref("");
const size = ref<PhotoSize | null>(null);
const crop = ref<PhotoCrop | null>(null);

const imageStyle = computed(() => {
  if (!size.value || !crop.value) return { visibility: "hidden" as const };
  const { left, top, width, height } = cropRect(size.value, crop.value);
  const pct = (px: number, frame: number) => `${(px / frame) * 100}%`;
  return {
    width: pct(size.value.width, width),
    height: pct(size.value.height, height),
    left: pct(-left, width),
    top: pct(-top, height),
  };
});

function clearSource() {
  if (source.value) URL.revokeObjectURL(source.value);
  source.value = "";
  size.value = null;
  crop.value = null;
  pointers.clear();
}

function onPick(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  clearSource();
  error.value = "";
  removed.value = false;
  source.value = URL.createObjectURL(file);
}

function onLoad() {
  const img = image.value;
  if (!img?.naturalWidth || !img.naturalHeight) return onError();
  size.value = { width: img.naturalWidth, height: img.naturalHeight };
  crop.value = centreCrop(size.value, TRIP_PHOTO_ASPECT);
}

function onError() {
  clearSource();
  error.value = t("This photo can't be opened. Try another one.");
}

function undo() {
  clearSource();
  removed.value = false;
  error.value = "";
}

// ── Moving the photo: one finger drags, two zoom around the point between them ──
const pointers = new Map<number, { x: number; y: number }>();

function middle() {
  const all = [...pointers.values()];
  const [a, b] = all;
  if (!a) return null;
  if (!b) return { ...a, spread: 0 };
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spread: Math.hypot(a.x - b.x, a.y - b.y) };
}

function onPointerDown(e: PointerEvent) {
  if (!crop.value || pointers.size >= 2) return;
  frame.value?.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
}

function onPointerMove(e: PointerEvent) {
  const box = frame.value?.getBoundingClientRect();
  if (!pointers.has(e.pointerId) || !box?.width || !size.value || !crop.value) return;
  const was = middle()!;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  const now = middle()!;
  let next = panCrop(size.value, crop.value, (now.x - was.x) / box.width, (now.y - was.y) / box.height);
  if (was.spread > 0 && now.spread > 0) {
    next = zoomCrop(size.value, next, (next.zoom * now.spread) / was.spread, (now.x - box.left) / box.width, (now.y - box.top) / box.height);
  }
  crop.value = next;
}

function onPointerEnd(e: PointerEvent) {
  pointers.delete(e.pointerId);
}

const STEPS: Record<string, [number, number]> = { ArrowLeft: [-0.05, 0], ArrowRight: [0.05, 0], ArrowUp: [0, -0.05], ArrowDown: [0, 0.05] };
function onKeydown(e: KeyboardEvent) {
  const step = STEPS[e.key];
  if (!step || !size.value || !crop.value) return;
  e.preventDefault();
  crop.value = panCrop(size.value, crop.value, step[0], step[1]);
}

function onZoom(e: Event) {
  if (size.value && crop.value) crop.value = zoomCrop(size.value, crop.value, Number((e.target as HTMLInputElement).value));
}

/** What is in the frame as a new JPEG: only pixels go in, none of the file's details (place, time, camera). */
function render(): string {
  const img = image.value;
  if (!img || !size.value || !crop.value) throw new Error("This photo can't be opened. Try another one.");
  const { left, top, width, height } = cropRect(size.value, crop.value);
  const canvas = document.createElement("canvas");
  // A small photo is not blown up: the screen does that just as well.
  canvas.width = Math.min(TRIP_PHOTO_WIDTH, Math.round(width));
  canvas.height = Math.round(canvas.width / TRIP_PHOTO_ASPECT);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, left, top, width, height, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.82, 0.7, 0.55, 0.4]) {
    const photo = canvas.toDataURL("image/jpeg", quality);
    if (photo.length <= TRIP_PHOTO_MAX_CHARS) return photo;
  }
  throw new Error("This photo can't be opened. Try another one.");
}

/** What the form saves: a new photo, null to remove the saved one, undefined to leave it as it is. */
function change(): string | null | undefined {
  if (source.value) return render();
  return removed.value ? null : undefined;
}

defineExpose({ change });
onUnmounted(clearSource);
</script>
