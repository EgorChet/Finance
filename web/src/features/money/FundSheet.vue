<template>
  <BottomSheet :open="open" :title="title" @close="emit('close')">
    <template v-if="months.length">
      <p class="fs-total">{{ formatIlsWhole(total) }}</p>
      <p class="fs-sub">{{ t("Put aside from {n} {n|payslip|payslips}", { n: months.length }) }}</p>

      <svg :viewBox="`0 0 ${W} ${H}`" class="fs-svg" role="img" :aria-label="title" @pointermove="onMove" @pointerdown="onMove" @pointerleave="active = null">
        <g v-for="(b, i) in bars" :key="b.id">
          <rect :x="b.x" :width="b.w" :y="b.yEmployer" :height="b.hEmployer" :fill="color" fill-opacity="0.45" rx="1.5" />
          <rect :x="b.x" :width="b.w" :y="b.yEmployee" :height="b.hEmployee" :fill="color" rx="1.5" />
          <rect v-if="i === shownIndex" :x="b.x - 1" :width="b.w + 2" y="0" :height="H" class="fs-cursor" />
        </g>
      </svg>
      <p class="fs-legend">
        <span><i :style="{ background: color }" />{{ t("You") }}</span>
        <span><i :style="{ background: color, opacity: 0.45 }" />{{ t("Employer") }}</span>
      </p>

      <div class="fs-pick">
        <strong>{{ monthText(shownMonth) }}</strong>
        <span>{{ formatIlsWhole(pick(shownMonth).you + pick(shownMonth).employer) }}</span>
        <small>{{ t("You") }} {{ formatIlsWhole(pick(shownMonth).you) }} · {{ t("Employer") }} {{ formatIlsWhole(pick(shownMonth).employer) }}</small>
      </div>

      <ul class="fs-facts">
        <li><span>{{ t("Average per month") }}</span><strong>{{ formatIlsWhole(total / months.length) }}</strong></li>
        <li><span>{{ t("Last 12 months") }}</span><strong>{{ formatIlsWhole(last12) }}</strong></li>
        <li><span>{{ t("You") }}</span><strong>{{ formatIlsWhole(totalYou) }}</strong></li>
        <li><span>{{ t("Employer") }}</span><strong>{{ formatIlsWhole(totalEmployer) }}</strong></li>
      </ul>

      <h4 class="fs-h">{{ t("By month") }}</h4>
      <ul class="fs-list">
        <li v-for="m in listed" :key="m.id">
          <span>{{ monthText(m) }}</span><strong>{{ formatIlsWhole(pick(m).you + pick(m).employer) }}</strong>
        </li>
      </ul>
      <button v-if="months.length > 6" type="button" class="fs-more" @click="showAll = !showAll">
        {{ showAll ? t("Show less") : t("Show all") }}
      </button>
      <p class="fs-note">{{ t("From the payslips on file, not the account balance: returns and fees are not included.") }}</p>
    </template>
    <p v-else class="fs-note">{{ t("No payslips yet.") }}</p>
  </BottomSheet>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { dateTag, t } from "@/shared/i18n";
import BottomSheet from "@/shared/components/BottomSheet.vue";
import { formatIlsWhole } from "@/shared/utils/format";
import type { SavingsMonth } from "@core/salary/payslip";

export type FundKey = "all" | "pension" | "pitzuim" | "study";

const props = defineProps<{ open: boolean; fund: FundKey; title: string; color: string; months: SavingsMonth[] }>();
const emit = defineEmits<{ close: [] }>();

/** What one month put into this fund: your part and the employer's. */
function pick(m: SavingsMonth | undefined) {
  if (!m) return { you: 0, employer: 0 };
  if (props.fund === "pension") return { you: m.pensionEmployee, employer: m.pensionEmployer };
  if (props.fund === "all") return { you: m.pensionEmployee + m.studyFundEmployee, employer: m.pensionEmployer + m.studyFundEmployer + m.severance };
  if (props.fund === "study") return { you: m.studyFundEmployee, employer: m.studyFundEmployer };
  return { you: 0, employer: m.severance };
}

const rows = computed(() => props.months.map((m) => ({ m, ...pick(m) })));
const total = computed(() => rows.value.reduce((s, r) => s + r.you + r.employer, 0));
const totalYou = computed(() => rows.value.reduce((s, r) => s + r.you, 0));
const totalEmployer = computed(() => rows.value.reduce((s, r) => s + r.employer, 0));
const last12 = computed(() => rows.value.slice(-12).reduce((s, r) => s + r.you + r.employer, 0));

const W = 320;
const H = 120;
const MAX_BAR = 40;
const bars = computed(() => {
  const n = rows.value.length;
  const gap = n > 24 ? 1 : 3;
  // One or two payslips: ordinary bars from the left, not a solid block.
  const w = Math.min(MAX_BAR, Math.max(2, (W - gap * (n - 1)) / n));
  const max = Math.max(1, ...rows.value.map((r) => r.you + r.employer));
  return rows.value.map((r, i) => {
    const hYou = (r.you / max) * (H - 4);
    const hEmp = (r.employer / max) * (H - 4);
    return {
      id: r.m.id,
      x: i * (w + gap),
      w,
      hEmployee: hYou,
      hEmployer: hEmp,
      yEmployee: H - hYou,
      yEmployer: H - hYou - hEmp,
    };
  });
});

const active = ref<number | null>(null);
const shownIndex = computed(() => active.value ?? rows.value.length - 1);
const shownMonth = computed(() => props.months[shownIndex.value]);
function onMove(e: PointerEvent) {
  const n = rows.value.length;
  if (!n) return;
  const box = (e.currentTarget as SVGElement).getBoundingClientRect();
  const step = n > 1 ? bars.value[1].x : W;
  active.value = Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * (W / step))));
}

const monthText = (m: SavingsMonth | undefined) =>
  m ? new Date(m.year, m.month - 1, 1).toLocaleDateString(dateTag(), { month: "long", year: "numeric" }) : "";

const showAll = ref(false);
const listed = computed(() => {
  const newestFirst = [...props.months].reverse();
  return showAll.value ? newestFirst : newestFirst.slice(0, 6);
});
</script>

<style scoped>
.fs-total {
  margin: 0;
  font-size: 1.9rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.fs-sub,
.fs-note {
  margin: 0.15rem 0 0;
  font-size: 0.8rem;
  color: var(--text-muted);
}
.fs-note {
  margin-top: 0.8rem;
}
.fs-svg {
  display: block;
  width: 100%;
  height: auto;
  margin-top: 0.9rem;
  touch-action: pan-y;
}
.fs-cursor {
  fill: var(--text);
  fill-opacity: 0.08;
}
.fs-legend {
  display: flex;
  gap: 1rem;
  margin: 0.4rem 0 0;
  font-size: 0.78rem;
  color: var(--text-muted);
}
.fs-legend i {
  display: inline-block;
  width: 0.6rem;
  height: 0.6rem;
  border-radius: 2px;
  margin-right: 0.35rem;
}
.fs-pick {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 0.1rem 0.75rem;
  margin-top: 0.8rem;
  padding: 0.7rem 0.8rem;
  border-radius: 12px;
  background: var(--surface-alt);
  font-variant-numeric: tabular-nums;
}
.fs-pick small {
  grid-column: 1 / -1;
  color: var(--text-muted);
}
.fs-facts,
.fs-list {
  list-style: none;
  margin: 0.9rem 0 0;
  padding: 0;
}
.fs-facts li,
.fs-list li {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
  min-height: 2.5rem;
  border-top: 1px solid var(--border);
  font-variant-numeric: tabular-nums;
}
.fs-facts span {
  color: var(--text-muted);
}
.fs-h {
  margin: 1.1rem 0 0;
  font-size: 0.9rem;
}
.fs-more {
  min-height: 2.5rem;
  width: 100%;
  background: none;
  border: 0;
  color: var(--accent, #ffcf3f);
  font: inherit;
}
</style>
