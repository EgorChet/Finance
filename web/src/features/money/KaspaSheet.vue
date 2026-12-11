<template>
  <BottomSheet :open="open" :title="t('Crypto (Kaspa)')" @close="emit('close')">
    <div class="seg ks-seg" role="tablist" :aria-label="t('Period')">
      <button v-for="r in ranges" :key="r.key" type="button" role="tab" class="seg-btn" :class="{ 'seg-btn--on': range === r.key }" :aria-selected="range === r.key" @click="range = r.key">{{ r.label }}</button>
    </div>
    <AppLoader v-if="loading" variant="card" title="Counting your savings" />
    <p v-else-if="error" class="ks-error">{{ t("Price history is unavailable right now.") }}</p>
    <template v-else-if="points.length > 1">
      <PriceChart :points="points" color="#49eacb" :label="t('Kaspa price')" :format="(v) => `$${v.toFixed(4)}`" :format-date="dateText" />
      <ul class="ks-facts">
        <li><span>{{ t("Change over the period") }}</span><strong :class="change < 0 ? 'is-down' : 'is-up'">{{ change < 0 ? "−" : "+" }}{{ Math.abs(change).toLocaleString(dateTag(), { maximumFractionDigits: 1 }) }}%</strong></li>
        <li><span>{{ t("Lowest") }}</span><strong>${{ low.toFixed(4) }}</strong></li>
        <li><span>{{ t("Highest") }}</span><strong>${{ high.toFixed(4) }}</strong></li>
        <li v-if="holdingUsd != null"><span>{{ t("Your holding now") }}</span><strong>{{ formatUsd(holdingUsd, 0) }}</strong></li>
      </ul>
      <p class="ks-note">{{ t("Daily closing prices (weekly for all time), in dollars. Touch the chart to see a day.") }}</p>
    </template>
  </BottomSheet>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { dateTag, t } from "@/shared/i18n";
import AppLoader from "@/shared/components/AppLoader.vue";
import BottomSheet from "@/shared/components/BottomSheet.vue";
import PriceChart from "@/features/money/PriceChart.vue";
import { fetchKaspaHistory, type KaspaHistory } from "@/shared/api/client";
import { useAuthStore } from "@/shared/stores/auth";
import { formatUsd } from "@/shared/utils/format";

const props = defineProps<{ open: boolean; holdingUsd: number | null }>();
const emit = defineEmits<{ close: [] }>();
const auth = useAuthStore();

const range = ref<KaspaHistory["range"]>("year");
const ranges = computed(() => [
  { key: "month" as const, label: t("Month") },
  { key: "year" as const, label: t("Year") },
  { key: "all" as const, label: t("Max") },
]);
const cache = new Map<string, [number, number][]>();
const points = ref<[number, number][]>([]);
const loading = ref(false);
const error = ref(false);

async function load() {
  error.value = false;
  const asked = range.value;
  const hit = cache.get(asked);
  if (hit) {
    points.value = hit;
    loading.value = false;
    return;
  }
  loading.value = true;
  try {
    const h = await fetchKaspaHistory(auth.isDemo, asked, auth.token || undefined);
    cache.set(asked, h.points);
    if (asked === range.value) points.value = h.points;
  } catch {
    if (asked === range.value) {
      points.value = [];
      error.value = true;
    }
  } finally {
    if (asked === range.value) loading.value = false;
  }
}
watch(() => [props.open, range.value] as const, ([open]) => open && void load(), { immediate: true });

const change = computed(() => {
  const p = points.value;
  return p.length > 1 ? (p[p.length - 1][1] / p[0][1] - 1) * 100 : 0;
});
const low = computed(() => Math.min(...points.value.map((p) => p[1])));
const high = computed(() => Math.max(...points.value.map((p) => p[1])));
const dateText = (ms: number) =>
  new Date(ms).toLocaleDateString(dateTag(), { day: "numeric", month: "short", year: range.value === "month" ? undefined : "numeric" });
</script>

<style scoped>
.ks-seg {
  margin-bottom: 0.9rem;
}
.ks-facts {
  list-style: none;
  margin: 1rem 0 0;
  padding: 0;
}
.ks-facts li {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  min-height: 2.5rem;
  align-items: center;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}
.ks-facts span {
  color: var(--text-muted);
}
.ks-facts strong {
  font-variant-numeric: tabular-nums;
}
.is-up {
  color: #34d399;
}
.is-down {
  color: #f87171;
}
.ks-note,
.ks-error {
  margin: 0.8rem 0 0;
  font-size: 0.8rem;
  color: var(--text-muted);
}
</style>
