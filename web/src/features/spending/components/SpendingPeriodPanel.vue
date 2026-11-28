<template>
  <section class="pd">
    <div class="pd-hero">
      <div class="pd-hero-top">
        <span class="pd-hero-label">{{ tr(analysis.current.label) }}</span>
        <span class="pd-hero-range">{{ formatRange(analysis.current) }}</span>
      </div>
      <p class="pd-hero-value">{{ whole(analysis.currentTotal) }}</p>
      <p class="pd-hero-sub">
        {{ t("{amount} a cycle on average", { amount: whole(analysis.avgPerCycle) }) }} · {{ t("{n} {n|charge|charges}", { n: analysis.transactionCount }) }}
      </p>
      <p v-if="analysis.priorComparable && totalTrend" class="pd-chip" :class="`pd-chip--${totalTrend.cls}`">
        {{ totalTrend.text }}
      </p>
      <p v-else-if="!analysis.priorComparable" class="pd-hero-note">
        {{ t("No comparison — the statements don't reach far enough back.") }}
      </p>

      <div class="bh-stats">
        <div>
          <span>{{ t("Everyday") }}</span>
          <strong>{{ whole(analysis.everyday) }}</strong>
        </div>
        <div>
          <span>{{ t("Bills & fixed") }}</span>
          <strong>{{ whole(analysis.fixed) }}</strong>
        </div>
        <div>
          <span>{{ t("Cycles") }}</span>
          <strong>{{ analysis.cyclesWithData }}</strong>
        </div>
      </div>
    </div>

    <MonthBars v-if="monthItems.length > 1" :items="monthItems" title="Cycle by cycle" />

    <section class="pd-card">
      <h3 class="pd-card-title">{{ t("Where it went") }}</h3>
      <ul v-if="topCategories.length" class="pd-cats">
        <li v-for="row in topCategories" :key="row.category" class="pd-cat-item">
          <button type="button" class="pd-cat" :aria-expanded="open.has(row.category)" @click="toggle(row.category)">
            <CategoryIcon :category="row.category" />
            <span class="pd-cat-body">
              <span class="pd-cat-top">
                <span class="pd-cat-name">{{ catName(row.category) }}</span>
                <b>{{ whole(row.current) }}</b>
              </span>
              <span class="pd-cat-track"><span :style="{ width: `${row.barPct}%` }" /></span>
              <span class="pd-cat-meta">
                <span>{{ t("{pct}% of spending", { pct: Math.round(row.sharePct) }) }}</span>
                <span v-if="row.trend" :class="`pd-trend--${row.trend.cls}`">{{ row.trend.text }}</span>
              </span>
            </span>
            <span class="pd-cat-chevron" :class="{ 'pd-cat-chevron--open': open.has(row.category) }" aria-hidden="true">›</span>
          </button>
          <ul v-if="open.has(row.category)" class="pd-subs">
            <li v-for="m in breakdown(row.category).rows" :key="m.name" class="pd-sub">
              <span class="pd-sub-name">{{ m.name }}<small>{{ subMeta(m) }}</small></span>
              <b>{{ whole(m.total) }}</b>
              <span class="pd-sub-pct">{{ Math.round((m.total / row.current) * 100) }}%</span>
            </li>
            <li v-if="breakdown(row.category).rest" class="pd-sub pd-sub--rest">
              <span class="pd-sub-name">{{ t("Other") }}<small>{{ t("{n} {n|payment|payments}", { n: breakdown(row.category).rest!.count }) }}</small></span>
              <b>{{ whole(breakdown(row.category).rest!.total) }}</b>
              <span class="pd-sub-pct">{{ Math.round((breakdown(row.category).rest!.total / row.current) * 100) }}%</span>
            </li>
          </ul>
        </li>
      </ul>
      <p v-else class="bx-empty-line">{{ t("No spending in this period.") }}</p>
    </section>
  </section>
</template>

<script setup lang="ts">
import { catName, dateTag, isRu, t, tr } from "@/shared/i18n";
import CategoryIcon from "@/shared/components/CategoryIcon.vue";
import { computed, ref } from "vue";
import { formatIlsWhole } from "@/shared/utils/format";
import MonthBars from "@/features/spending/components/MonthBars.vue";
import type { SpendingPeriodAnalysis } from "@/features/spending/utils/spendingPeriod";
import { merchantsInCategory, type MerchantShare } from "@/features/spending/utils/periodMerchants";
import type { Transaction } from "@/shared/types";

const props = defineProps<{ analysis: SpendingPeriodAnalysis; /** The period's charges, for the per-shop breakdown inside a category. */ transactions: Transaction[] }>();

/** Categories the user has opened to see who the money went to. */
const open = ref(new Set<string>());
function toggle(category: string) {
  const next = new Set(open.value);
  if (!next.delete(category)) next.add(category);
  open.value = next;
}
// A fresh cache whenever the period or its charges change.
const breakdowns = computed(() => {
  void props.analysis;
  void props.transactions;
  return new Map<string, ReturnType<typeof merchantsInCategory>>();
});
function breakdown(category: string) {
  const cache = breakdowns.value;
  let b = cache.get(category);
  if (!b) {
    b = merchantsInCategory(props.transactions, props.analysis.current, category);
    cache.set(category, b);
  }
  return b;
}
function subMeta(m: MerchantShare): string {
  if (m.count <= 1) return t("1 payment");
  return t("{n} {n|payment|payments} · up to {max}", { n: m.count, max: whole(m.max) });
}

const whole = (n: number) => formatIlsWhole(n);

/** Changes under ₪50 or 5% are noise. */
function trend(delta: number, base: number): { text: string; cls: "up" | "down" } | null {
  if (Math.abs(delta) < 50 || (base > 0 && Math.abs(delta) / base < 0.05)) return null;
  const pct = base > 0 ? ` (${Math.round((Math.abs(delta) / base) * 100)}%)` : "";
  return delta > 0 ? { text: `▲ ${whole(delta)}${pct}`, cls: "up" } : { text: `▼ ${whole(-delta)}${pct}`, cls: "down" };
}

const totalTrend = computed(() => {
  const a = props.analysis;
  const tt = trend(a.totalDelta, a.priorTotal);
  const prior = isRu() ? tr(a.prior.label) : a.prior.label.toLowerCase();
  if (!tt) return { text: t("About the same as the {prior}", { prior }), cls: "flat" };
  return { text: t("{change} vs the {prior}", { change: tt.text, prior }), cls: tt.cls };
});

const topCategories = computed(() => {
  const rows = props.analysis.categories.filter((r) => r.current > 0).slice(0, 10);
  const max = Math.max(1, ...rows.map((r) => r.current));
  return rows.map((r) => ({
    ...r,
    barPct: Math.max(2, Math.round((r.current / max) * 100)),
    trend: props.analysis.priorComparable ? trend(r.delta, r.prior) : null,
  }));
});

const monthItems = computed(() =>
  props.analysis.cycleTotals.map((m) => {
    const [y, mo] = m.key.split("-").map(Number);
    return { key: m.key, label: new Date(y, mo - 1, 1).toLocaleDateString(dateTag(), { month: "short" }), total: m.total };
  }),
);

function formatRange(window: { start: string; end: string }): string {
  const fmt = (iso: string) =>
    new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString(dateTag(), { day: "numeric", month: "short", year: "numeric" });
  return `${fmt(window.start)} – ${fmt(window.end)}`;
}
</script>
