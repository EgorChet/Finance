<template>
  <figure class="pc" @pointerleave="active = null">
    <svg :viewBox="`0 0 ${W} ${H}`" class="pc-svg" role="img" :aria-label="label" @pointermove="onMove" @pointerdown="onMove">
      <defs>
        <linearGradient :id="gid" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" :stop-color="color" stop-opacity="0.28" />
          <stop offset="1" :stop-color="color" stop-opacity="0" />
        </linearGradient>
      </defs>
      <path :d="area" :fill="`url(#${gid})`" />
      <path :d="line" fill="none" :stroke="color" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
      <template v-if="shown">
        <line :x1="shown.x" :x2="shown.x" y1="0" :y2="H" class="pc-cursor" />
        <circle :cx="shown.x" :cy="shown.y" r="4" :fill="color" />
      </template>
    </svg>
    <figcaption class="pc-cap">
      <strong>{{ valueText }}</strong>
      <span>{{ dateText }}</span>
    </figcaption>
  </figure>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";

const props = defineProps<{
  /** [time ms, value], oldest first. */
  points: [number, number][];
  color: string;
  label: string;
  format: (v: number) => string;
  formatDate: (ms: number) => string;
}>();

const W = 320;
const H = 150;
const PAD = 6;
const gid = `pc-${Math.random().toString(36).slice(2, 8)}`;

const geo = computed(() => {
  const pts = props.points;
  if (pts.length < 2) return [];
  const t0 = pts[0][0];
  const t1 = pts[pts.length - 1][0];
  const values = pts.map((p) => p[1]);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  return pts.map(([time, v]) => ({
    time,
    v,
    x: PAD + ((time - t0) / (t1 - t0 || 1)) * (W - PAD * 2),
    y: PAD + (1 - (v - lo) / span) * (H - PAD * 2),
  }));
});

const line = computed(() => geo.value.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(""));
const area = computed(() => (geo.value.length ? `${line.value}L${W} ${H}L0 ${H}Z` : ""));

const active = ref<number | null>(null);
const shown = computed(() => {
  const g = geo.value;
  if (!g.length) return null;
  return g[active.value ?? g.length - 1];
});
const valueText = computed(() => (shown.value ? props.format(shown.value.v) : ""));
const dateText = computed(() => (shown.value ? props.formatDate(shown.value.time) : ""));

function onMove(e: PointerEvent) {
  const g = geo.value;
  if (!g.length) return;
  const box = (e.currentTarget as SVGElement).getBoundingClientRect();
  const x = ((e.clientX - box.left) / box.width) * W;
  let best = 0;
  for (let i = 1; i < g.length; i++) if (Math.abs(g[i].x - x) < Math.abs(g[best].x - x)) best = i;
  active.value = best;
}
</script>

<style scoped>
.pc {
  margin: 0;
}
.pc-svg {
  display: block;
  width: 100%;
  height: auto;
  touch-action: pan-y;
}
.pc-cursor {
  stroke: var(--text-muted);
  stroke-width: 1;
  stroke-dasharray: 3 3;
}
.pc-cap {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 0.75rem;
  margin-top: 0.4rem;
  font-variant-numeric: tabular-nums;
}
.pc-cap span {
  font-size: 0.8rem;
  color: var(--text-muted);
}
</style>
