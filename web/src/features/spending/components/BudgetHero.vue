<template>
  <div
    class="bh"
    :class="[`bh--${shown.tone}`, { 'bh--preview': ahead > 0 }]"
    role="button"
    tabindex="0"
    :aria-label="`${t(shown.status)}. ${headline}. ${t('Open details')}`"
    @click="sheetOpen = true"
    @keydown.enter.prevent="sheetOpen = true"
    @keydown.space.prevent="sheetOpen = true"
  >
    <div class="bh-top">
      <span class="bh-pill"><span class="bh-dot" />{{ t(shown.status) }}</span>
      <span v-if="!planAt || maxAhead === 0" class="bh-day">{{ t("Day {n} of {total}", { n: shown.dayIndex, total: shown.cycleLength }) }}</span>
      <!-- Step ahead to see the card on a later day if nothing more is spent (up to 14 days). -->
      <span v-else class="bh-day bh-day-step" :class="{ 'bh-day-step--on': ahead > 0 }" @click.stop @keydown.stop>
        <button type="button" class="bh-step" :disabled="ahead === 0" :aria-label="t('One day less')" @click="ahead--">‹</button>
        <span :title="t('What if I spend nothing?')">{{ t("Day {n} of {total}", { n: shown.dayIndex, total: shown.cycleLength }) }}</span>
        <button type="button" class="bh-step" :disabled="ahead >= maxAhead" :aria-label="t('One day more')" @click="ahead++">›</button>
      </span>
    </div>

    <!-- The big number on the left; the small status chips stacked on the right, so they take no extra height. -->
    <div class="bh-main">
      <div class="bh-main-figure">
        <template v-if="shown.moneyLeft >= 0 && shown.daysLeft > 0">
          <p class="bh-label">{{ t("You can spend") }}</p>
          <p class="bh-value">{{ whole(shown.perDayLeft) }}<span class="bh-unit">{{ t("/day") }}</span></p>
        </template>
        <template v-else-if="shown.moneyLeft < 0">
          <p class="bh-label">{{ t("Over budget by") }}</p>
          <p class="bh-value">{{ whole(-shown.moneyLeft) }}</p>
        </template>
        <template v-else>
          <p class="bh-label">{{ t("Left at the end") }}</p>
          <p class="bh-value">{{ whole(shown.moneyLeft) }}</p>
        </template>
      </div>
      <div v-if="setAsideLine || streak || dateTitle" class="bh-chips">
        <span v-if="dateTitle" class="bh-date"><b>{{ dateTitle }}</b><small>· {{ dateSub }}</small></span>
        <span v-if="streak" class="bh-chip bh-chip--good">👍 {{ t("{n} {n|day|days} on track", { n: streak.days }) }}</span>
        <span v-if="setAsideLine" class="bh-chip">{{ setAsideLine }}</span>
      </div>
    </div>
    <p class="bh-sub">{{ subline }}</p>
    <p v-if="overBudgetStatementLine" class="bh-sub-note">{{ overBudgetStatementLine }}</p>
    <p v-if="ahead" class="bh-preview-note">
      {{ t("In {n} {n|day|days}, spending nothing", { n: ahead }) }}
      <button type="button" class="bh-today-btn" @click.stop="ahead = 0" @keydown.stop>{{ t("Back to today") }}</button>
    </p>
    <p v-if="arrivedNames.length" class="bh-preview-note bh-preview-change">
      {{ t("Assumes these bills come as expected: {names}", { names: arrivedNames.join(", ") }) }}
    </p>

    <div class="bh-chart-wrap">
      <svg class="bh-chart" :viewBox="`0 0 ${W} ${H}`" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient :id="gradId" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="currentColor" stop-opacity="0.22" />
            <stop offset="100%" stop-color="currentColor" stop-opacity="0" />
          </linearGradient>
        </defs>
        <path v-if="actualArea" :d="actualArea" :fill="`url(#${gradId})`" />
        <path v-if="gapUnder" :d="gapUnder" class="bh-chart-gap bh-chart-gap--under" />
        <path v-if="gapOverArea" :d="gapOverArea" class="bh-chart-gap bh-chart-gap--over" />
        <path :d="planPath" class="bh-chart-plan" />
        <path v-if="actualPath" :d="actualPath" class="bh-chart-actual" />
      </svg>
      <!-- Outside the stretched drawing, so it stays round at every width. -->
      <span v-if="todayPoint" class="bh-today-dot" aria-hidden="true" :style="{ left: `${(todayPoint.x / W) * 100}%`, top: `${(todayPoint.y / H) * 100}%` }" />
      <span
        v-if="todayPoint && gapLabel"
        class="bh-gap-label"
        :class="gapOver ? 'bh-gap-label--over' : 'bh-gap-label--under'"
        :style="{
          left: `${(todayPoint.x / W) * 100}%`,
          top: `${(todayPoint.y / H) * 100}%`,
          transform: todayPoint.x < W * 0.3 ? 'translate(-10%, -150%)' : 'translate(-100%, -150%)',
        }"
      >{{ gapLabel }}</span>
    </div>
    <div class="bh-axis" aria-hidden="true">
      <span>{{ t("Day {n}", { n: 1 }) }}</span>
      <span v-if="zoomed && windowEnd < shown.cycleLength">{{ t("Day {n}", { n: windowEnd }) }} →</span>
      <span v-else>{{ t("Day {n}", { n: shown.cycleLength }) }}</span>
    </div>
    <div class="bh-legend">
      <span aria-hidden="true"><i class="bh-key bh-key--actual" />{{ t("You") }}</span>
      <span aria-hidden="true"><i class="bh-key bh-key--plan" />{{ t("Your usual pace") }}</span>
      <button
        v-if="shown.daysLeft > 0 && shown.dayIndex < shown.cycleLength * 0.7"
        type="button"
        class="bh-zoom"
        @click.stop="zoomed = !zoomed"
        @keydown.stop
      >
        {{ zoomed ? t("Whole cycle") : t("Zoom in") }}
      </button>
    </div>

    <div class="bh-budget">
      <div class="bh-budget-head">
        <span>{{ t("Budget this month") }}</span>
        <strong>{{ whole(shown.budget) }}</strong>
      </div>
      <p v-if="extrasTotal > 0" class="bh-budget-extra">{{ whole(shown.budget - extrasTotal) }} + {{ t("{amount} extra", { amount: whole(extrasTotal) }) }}</p>
      <div class="bh-split" aria-hidden="true">
        <span class="bh-split-spent" :style="{ width: `${split.spent}%` }" />
        <span class="bh-split-aside" :style="{ width: `${split.aside}%` }" />
        <span class="bh-split-free" :style="{ width: `${split.free}%` }" />
      </div>
    </div>

    <div class="bh-stats">
      <div>
        <span><i class="bh-dot-key bh-dot-key--spent" />{{ t("Spent") }}</span>
        <strong>{{ whole(shown.spentOnCap) }}</strong>
      </div>
      <div>
        <span><i class="bh-dot-key bh-dot-key--aside" />{{ t("Set aside") }}</span>
        <strong>{{ whole(reserved) }}</strong>
      </div>
      <div>
        <span><i class="bh-dot-key bh-dot-key--free" />{{ shown.moneyLeft < 0 ? t("Over") : t("Free to spend") }}</span>
        <strong>{{ whole(shown.moneyLeft < 0 ? -shown.moneyLeft : Math.max(0, shown.flexLeft)) }}</strong>
      </div>
    </div>
  </div>

  <Teleport to="body">
    <div v-if="sheetOpen" class="confirm-overlay bh-overlay" @click.self="sheetOpen = false">
      <div class="everyday-breakdown-dialog bh-sheet" role="dialog" aria-modal="true" aria-labelledby="bh-sheet-title">
        <header class="bh-sheet-head">
          <h3 id="bh-sheet-title">{{ t(shown.status) }}</h3>
          <button ref="closeBtn" type="button" class="btn bh-sheet-close" @click="sheetOpen = false">{{ t("Done") }}</button>
        </header>
        <p class="bh-sheet-lead">{{ explanation }}</p>

        <section v-if="tight" class="bh-tight">
          <p class="bh-tight-title">{{ t("Getting back on track") }}</p>
          <p v-if="streak" class="bh-tight-good">
            👍 {{ t("Doing well: the last {n} {n|day|days} you kept under {limit} a day (about {avg} a day).", { n: streak.days, limit: whole(streak.limit), avg: whole(streak.avgPerDay) }) }}
            <template v-if="streak.daysToClose != null">
              {{ t("Keep it up — about {n} more {n|day|days} like this and you're back on track.", { n: streak.daysToClose }) }}
            </template>
            <template v-else>{{ t("Keep it up.") }}</template>
          </p>
          <p class="bh-tight-text">
            {{ t("After bills and what you've spent so far, you have {free} left for {n} {n|day|days}.", { free: whole(tight.freeLeft), n: shown.daysLeft }) }}
            {{ t("You usually spend about {need} on everyday things in that time — {short} more than you have.", { need: whole(tight.needAhead), short: whole(tight.shortBy) }) }}
          </p>
          <ul class="bh-tight-list">
            <li v-if="tight.noSpendDays != null">
              🚫 <b>{{ t("{n} no-spend {n|day|days}", { n: tight.noSpendDays }) }}</b> {{ t("and you're back on track — a normal day costs you about {amount}.", { amount: whole(tight.usualPerDay) }) }}
            </li>
            <li v-else>
              🚫 {{ t("Even no-spend days won't cover {amount} this cycle — it needs a top-up.", { amount: whole(tight.shortBy) }) }}
            </li>
            <li v-if="tight.cuts.length">
              ⏸ <b>{{ t("Or cut back on:") }}</b>
              {{ tight.cuts.map((c) => `${catName(c.category).toLowerCase()} ~${whole(c.usualAhead)}`).join(", ") }}
              {{ t("(usual for the days left).") }}
            </li>
            <li>
              💰 {{ t("Covering it from savings? Add a {amount} top-up for this month under", { amount: whole(topUpSuggestion) }) }}
              <RouterLink class="bh-link" to="/app/household#living-budget" @click="sheetOpen = false">{{ t("Budget") }} ›</RouterLink>
            </li>
          </ul>
        </section>

        <ul class="bh-rows">
          <template v-if="extrasTotal > 0">
            <li><span>{{ t("Base budget") }}</span><strong>{{ whole(shown.budget - extrasTotal) }}</strong></li>
            <li class="bh-rows-extra" @click="extrasOpen = !extrasOpen">
              <button type="button" class="bh-link" :aria-expanded="extrasOpen">
                + {{ t("Extra money") }} ({{ extras.length }}) {{ extrasOpen ? "▾" : "›" }}
              </button>
              <strong>{{ whole(extrasTotal) }}</strong>
            </li>
            <template v-if="extrasOpen">
              <li v-for="(e, i) in extras" :key="i" class="bh-rows-sub">
                <span>+ {{ tr(e.note) || t("Extra") }}</span><span>{{ whole(e.extra) }}</span>
              </li>
            </template>
          </template>
          <li v-else><span>{{ t("Budget this cycle") }}</span><strong>{{ whole(shown.budget) }}</strong></li>
          <li v-for="bill in billRows" :key="bill.label" class="bh-rows-sub">
            <span>− {{ bill.label }}</span><span>{{ whole(bill.amount) }}</span>
          </li>
          <li class="bh-rows-total"><span>{{ t("Everyday money this cycle") }}</span><strong>{{ whole(shown.flexBudget) }}</strong></li>
        </ul>

        <ul class="bh-rows">
          <li><span>{{ t("Usually spent by now") }}</span><strong>{{ whole(shown.plannedSoFar) }}</strong></li>
          <li>
            <button v-if="everydayEnabled" type="button" class="bh-link" @click="openEveryday">{{ t("You've spent") }} ›</button>
            <span v-else>{{ t("You've spent") }}</span>
            <strong>{{ whole(shown.flexSpent) }}</strong>
          </li>
          <li class="bh-rows-total" :class="shown.buffer >= 0 ? 'bh-good' : 'bh-bad'">
            <span>{{ shown.buffer >= 0 ? t("Under plan") : t("Over plan") }}</span>
            <strong>{{ whole(Math.abs(shown.buffer)) }}</strong>
          </li>
        </ul>

        <section v-if="shown.byThisDay" class="bh-compare">
          <div class="bh-compare-head">
            <p class="bh-compare-title">{{ t("By day {n}, cycle by cycle", { n: shown.byThisDay.day }) }}</p>
            <div class="seg bh-compare-seg" role="tablist">
              <button type="button" class="seg-btn" :class="{ 'seg-btn--on': compareMode === 'everyday' }" @click="compareMode = 'everyday'">{{ t("Everyday") }}</button>
              <button type="button" class="seg-btn" :class="{ 'seg-btn--on': compareMode === 'total' }" @click="compareMode = 'total'">{{ t("Everything") }}</button>
            </div>
          </div>
          <p class="bh-compare-note">{{ compareNote }}</p>
          <ul class="bh-compare-list">
            <li v-for="row in compareRows" :key="row.key" :class="{ 'bh-compare-row--now': row.now }">
              <span class="bh-compare-label">{{ tr(row.label) }}</span>
              <span class="bh-compare-track"><span :style="{ width: `${row.pct}%` }" /></span>
              <b>{{ whole(row.value) }}</b>
            </li>
          </ul>
        </section>

        <ul v-if="shown.daysLeft > 0" class="bh-rows">
          <li><span>{{ t("Left for {n} {n|day|days}", { n: shown.daysLeft }) }}</span><strong>{{ whole(Math.max(0, shown.flexLeft)) }}</strong></li>
          <li><span>{{ t("You can spend") }}</span><strong>{{ whole(shown.perDayLeft) }}{{ t("/day") }}</strong></li>
          <li><span>{{ t("You usually spend") }}</span><strong>{{ whole(shown.planPerDayAhead) }}{{ t("/day") }}</strong></li>
        </ul>

        <p class="bh-sheet-note">
          {{ curveNote }} {{ t("Green: at least 90% of what you usually need is left. Yellow: 75–90%. Red: less.") }}
        </p>
        <RouterLink class="bh-link" to="/app/household#living-budget" @click="sheetOpen = false">{{ t("Edit budget ›") }}</RouterLink>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { catName, isRu, t, tr } from "@/shared/i18n";
import { computed, nextTick, onUnmounted, ref, watch } from "vue";
import type { BudgetPlan } from "@/features/spending/utils/budgetPlan";
import { tightStreak } from "@core/spending/tightCycle";
import { PREVIEW_REGULAR_NOTE } from "@core/spending/regularCharges";
import type { Transaction } from "@/shared/types";
import { formatIlsWhole, roundMoney } from "@/shared/utils/format";

const props = defineProps<{
  plan: BudgetPlan;
  /** Recomputes the plan for another day; enables the "spend nothing for N days" preview. */
  planAt?: ((ref: Date, extra?: Transaction[]) => BudgetPlan | null) | null;
  /** This month's extra money, each addition separately. */
  extras?: { extra: number; note?: string }[];
  everydayEnabled?: boolean;
  /** Today's date, shown at the top of the right column ("Today" / "Sat, 28 Nov"). */
  dateTitle?: string;
  dateSub?: string;
  /** Total charges on the latest bank statement — shown under "Budget was …" when over. */
  lastStatementTotal?: number | null;
}>();

const emit = defineEmits<{ everyday: [] }>();

const sheetOpen = ref(false);

// ── Preview: the same card N days from now if nothing more is spent (0 = today) ──
const ahead = ref(0);
const maxAhead = computed(() => Math.max(0, Math.min(14, props.plan.daysLeft - 1)));
watch(maxAhead, (m) => {
  if (ahead.value > m) ahead.value = m;
});
const preview = computed((): BudgetPlan | null => {
  if (!ahead.value || !props.planAt) return null;
  const [y, m, d] = props.plan.cycleStart.split("-").map(Number);
  // "Today" in the plan's own terms (the demo's clock too), moved `ahead` days on.
  const todayDate = new Date(y, m - 1, d + props.plan.dayIndex - 1);
  const target = new Date(y, m - 1, d + props.plan.dayIndex - 1 + ahead.value);
  const iso = (dt: Date) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  const tomorrow = iso(new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate() + 1));
  const until = iso(target);
  // Bills expected by then are assumed to arrive on their date for the amount set aside
  // (a late one: tomorrow) — spending nothing doesn't stop bills from coming.
  const arrived: Transaction[] = [];
  for (const r of props.plan.regularCharges) {
    // No expected date (hairdresser, nails come whenever): keep them set aside.
    if (r.state !== "due" || !(r.amount > 0) || !r.date || r.coveredByBudget) continue;
    const date = r.date >= tomorrow ? r.date : tomorrow;
    if (date > until) continue;
    arrived.push({
      date,
      merchant_he: r.name,
      merchant_en: r.name,
      amount: r.amount,
      charge_amount: r.amount,
      transaction_type_he: "",
      category_he: null,
      category_en: "Subscriptions",
      notes: `${PREVIEW_REGULAR_NOTE}${r.id}`,
      merchant_known: true,
    });
  }
  return props.planAt(target, arrived);
});
/** Bills the preview assumes have come by then (names, for the note under the figure). */
const arrivedNames = computed(() => {
  const p = preview.value;
  if (!p) return [];
  return p.regularCharges
    .filter((r) => r.state === "posted" && props.plan.regularCharges.some((b) => b.id === r.id && b.state === "due"))
    .map((r) => tr(r.name).replace(/\s*\(.*\)\s*$/, ""));
});

/** What the card shows: today's plan, or the preview. */
const shown = computed(() => preview.value ?? props.plan);
const closeBtn = ref<HTMLButtonElement | null>(null);
const gradId = `bh-grad-${Math.random().toString(36).slice(2, 8)}`;

const whole = (n: number) => formatIlsWhole(n);

const headline = computed(() =>
  shown.value.daysLeft > 0 ? t("You can spend {amount} per day", { amount: whole(shown.value.perDayLeft) }) : "",
);

const subline = computed(() => {
  const p = shown.value;
  if (p.moneyLeft < 0) return t("Budget was {amount}", { amount: whole(p.budget) });
  if (p.daysLeft === 0) return t("of {amount}", { amount: whole(p.budget) });
  const days = t("{n} {n|day|days} left", { n: p.daysLeft });
  // On a tight cycle "under plan" vs a scaled-down pace misleads; the strip below says the real gap.
  if (p.tight) return `${days} · ${t("{amount} short ›", { amount: whole(p.tight.shortBy) })}`;
  if (Math.abs(p.buffer) < 1) return `${t("Right on plan")} · ${days}`;
  const amount = whole(Math.abs(p.buffer));
  return `${p.buffer > 0 ? t("{amount} under plan", { amount }) : t("{amount} over plan", { amount })} · ${days}`;
});

/** Under "Budget was …": statement charges only (incl. pending) — just the amount. */
const overBudgetStatementLine = computed(() => {
  if (shown.value.moneyLeft >= 0) return "";
  const total = props.lastStatementTotal;
  if (total == null || !(total > 0)) return "";
  return whole(total);
});

const billRows = computed(() =>
  shown.value.committedRows.map((r) => ({
    label:
      r.kind === "upcoming"
        ? `${tr(r.label)} · ${t("set aside, not charged yet")}`
        : r.kind === "vaad" && shown.value.vaadReserve > 0
          ? `${tr(r.label)} (${t("set aside")})`
          : tr(r.label),
    amount: r.amount,
  })),
);

const tight = computed(() => (shown.value.daysLeft > 0 ? shown.value.tight : null));

/**
 * Doing well inside a tight cycle: the last full days (before the day of the last sync, which
 * is still incomplete) were under what you can spend per day now.
 */
const streak = computed(() => {
  const p = shown.value;
  const tc = tight.value;
  if (!tc) return null;
  const lastFull = (p.byThisDay?.day ?? p.dayIndex) - 1;
  // The day still in progress is not counted, but it breaks the streak once it is already over the limit.
  const today = lastFull + 1;
  const todaySpent = (p.actualByDay[today - 1] ?? 0) - (today > 1 ? p.actualByDay[today - 2] ?? 0 : 0);
  if (todaySpent > p.perDayLeft) return null;
  return tightStreak(p.actualByDay, lastFull, p.perDayLeft, tc.usualPerDay, tc.shortBy);
});
/** Gap rounded up to the next ₪100. */
const topUpSuggestion = computed(() => (tight.value ? Math.ceil(tight.value.shortBy / 100) * 100 : 0));

const extras = computed(() => props.extras ?? []);
const extrasTotal = computed(() => roundMoney(extras.value.reduce((s, e) => s + (Number(e.extra) || 0), 0)));
const extrasOpen = ref(false);

/** Money already promised to charges that haven't gone through yet. */
const reserved = computed(() => roundMoney(shown.value.upcomingReserve + shown.value.vaadReserve));

/** Budget = spent + set aside + free; the bar shows the three shares (spent fills it when over). */
const split = computed(() => {
  const p = shown.value;
  const total = Math.max(p.budget, p.spentOnCap + reserved.value + Math.max(0, p.flexLeft), 1);
  const pct = (n: number) => Math.max(0, Math.min(100, (n / total) * 100));
  return { spent: pct(p.spentOnCap), aside: pct(reserved.value), free: pct(Math.max(0, p.flexLeft)) };
});

/** "🧾 6 bills to come" — why the daily number is lower (amount under Set aside, names in the sheet). */
const setAsideLine = computed(() => {
  if (reserved.value < 1 || shown.value.daysLeft === 0) return "";
  const names = shown.value.committedRows
    .filter((r) => r.kind === "upcoming")
    .map((r) => r.label.replace(/\s*\(.*\)\s*$/, ""));
  if (!names.length) return "";
  return `🧾 ${t("{n} {n|bill|bills} to come", { n: names.length })}`;
});

const explanation = computed(() => {
  const p = shown.value;
  if (p.moneyLeft < 0) return t("You've spent {amount} more than this cycle's budget.", { amount: whole(-p.moneyLeft) });
  if (p.daysLeft === 0) return t("The cycle is over with {amount} left.", { amount: whole(p.moneyLeft) });
  if (p.tone === "good") {
    // Green only because today's money is already spent: "spend as usual" would promise more than there is.
    if (p.flexLeft < 1) return t("Everyday money is spent exactly on plan: nothing is left until the cycle ends.");
    if (p.perDayLeft < p.planPerDayAhead) {
      return t("You're on plan, but there is no spare: {left} is left until the cycle ends.", { left: whole(p.flexLeft) });
    }
    return t("Keep spending like you usually do. You have {have} a day; you usually need {need}.", { have: whole(p.perDayLeft), need: whole(p.planPerDayAhead) });
  }
  return t("To finish within budget, keep to {have} a day — you usually spend {need}.", { have: whole(p.perDayLeft), need: whole(p.planPerDayAhead) });
});

const curveNote = computed(() =>
  shown.value.curve.learned
    ? t("\"Usual\" follows how you spent across your last {n} cycles, scaled to this month's budget.", { n: shown.value.curve.cyclesUsed })
    : t("\"Usual\" spreads the flexible money evenly until there are 3 past cycles to learn from."),
);

// ── By this day, cycle by cycle (plain amounts, no scaling) ──
const compareMode = ref<"everyday" | "total">("everyday");

function ordinal(n: number): string {
  if (isRu()) return `${n}-е`;
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

const compareRows = computed(() => {
  const b = shown.value.byThisDay;
  if (!b) return [];
  const key = compareMode.value;
  const rows = [
    { key: "now", label: t("This cycle"), value: b[key], now: true },
    ...b.past.map((p) => ({ key: p.cycleStart, label: p.label, value: p[key], now: false })),
  ].sort((a, c) => c.value - a.value);
  const max = Math.max(1, ...rows.map((r) => r.value));
  return rows.map((r) => ({ ...r, pct: Math.round((r.value / max) * 100) }));
});

const compareNote = computed(() => {
  const b = shown.value.byThisDay;
  if (!b) return "";
  const rank = compareMode.value === "everyday" ? b.everydayRank : b.totalRank;
  const n = b.past.length + 1;
  const what = compareMode.value === "everyday" ? t("everyday spending (what the card paces)") : t("everything on the card, incl. bills and installments");
  const asOf = b.dataAsOf
    ? ` ${t("Compared through day {n}: your card data is from the {date} sync.", { n: b.day, date: `${b.dataAsOf.slice(8, 10)}/${b.dataAsOf.slice(5, 7)}` })}`
    : "";
  const place = rank === 1 ? t("The most") : t("{ord} most", { ord: ordinal(rank) });
  return `${t("{place} of {n} cycles — {what}, actual shekels, nothing scaled.", { place, n, what })}${asOf}`;
});

// ── Chart ──
// Zoomed by default: days so far plus a little ahead, height fitted to that window, so a
// real difference from your usual pace is visible instead of a few pixels on a month-high scale.
const W = 300;
const H = 96;
const PAD = 6;
const zoomed = ref(true);

const windowEnd = computed(() => {
  const L = shown.value.cycleLength;
  if (!zoomed.value) return L;
  return Math.min(L, Math.max(7, Math.ceil(shown.value.dayIndex * 1.4) + 1));
});

const maxY = computed(() => {
  const end = windowEnd.value;
  const plan = shown.value.planByDay.slice(0, end);
  const top = Math.max(1, ...shown.value.actualByDay, ...plan);
  return top * (zoomed.value ? 1.15 : 1.06);
});

const x = (day: number) => (day / windowEnd.value) * W;
const y = (v: number) => H - PAD - (v / maxY.value) * (H - PAD * 2);

const planPoints = computed(() => [
  { x: 0, y: y(0) },
  ...shown.value.planByDay.slice(0, windowEnd.value).map((v, i) => ({ x: x(i + 1), y: y(v) })),
]);

const toPath = (pts: { x: number; y: number }[]) =>
  pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

const planPath = computed(() => toPath(planPoints.value));

const actualPoints = computed(() => {
  const a = shown.value.actualByDay;
  if (!a.length) return [];
  return [{ x: 0, y: y(0) }, ...a.map((v, i) => ({ x: x(i + 1), y: y(v) }))];
});

const actualPath = computed(() => (actualPoints.value.length ? toPath(actualPoints.value) : ""));

const actualArea = computed(() => {
  const pts = actualPoints.value;
  if (!pts.length) return "";
  const last = pts[pts.length - 1];
  return `${actualPath.value} L${last.x.toFixed(1)},${H} L0,${H} Z`;
});

/**
 * Shaded band between your line and the usual-pace line, up to today: red on the days you
 * were above your usual pace, green on the days you were below. (Smaller y = higher on screen.)
 */
function gapBand(pick: (actualY: number, planY: number) => number): string {
  const a = actualPoints.value;
  if (a.length < 2) return "";
  const p = planPoints.value.slice(0, a.length);
  const edge = a.map((pt, i) => ({ x: pt.x, y: pick(pt.y, p[i]?.y ?? pt.y) }));
  const back = [...p].reverse();
  return `${toPath(edge)} ${back.map((pt) => `L${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ")} Z`;
}
const gapOverArea = computed(() => gapBand((ay, py) => Math.min(ay, py)));
const gapUnder = computed(() => gapBand((ay, py) => Math.max(ay, py)));

/** Same number as the "over / under plan" line above the chart. */
const gapOver = computed(() => shown.value.buffer < 0);
const gapLabel = computed(() => {
  const b = shown.value.buffer;
  if (Math.abs(b) < 1) return "";
  return `${b < 0 ? "+" : "−"}${whole(Math.abs(b))}`;
});

const todayPoint = computed(() => {
  const pts = actualPoints.value;
  return pts.length ? pts[pts.length - 1] : null;
});

function openEveryday() {
  sheetOpen.value = false;
  emit("everyday");
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === "Escape") sheetOpen.value = false;
}

watch(sheetOpen, (open) => {
  document.body.style.overflow = open ? "hidden" : "";
  if (open) {
    document.addEventListener("keydown", onKeydown);
    void nextTick(() => closeBtn.value?.focus());
  } else {
    document.removeEventListener("keydown", onKeydown);
  }
});

onUnmounted(() => {
  document.removeEventListener("keydown", onKeydown);
  if (sheetOpen.value) document.body.style.overflow = "";
});
</script>

<style scoped>
.bh-today-dot {
  position: absolute;
  width: 10px;
  height: 10px;
  border: 2px solid var(--surface);
  border-radius: 50%;
  background: var(--bh-tone);
  transform: translate(-50%, -50%);
  pointer-events: none;
}
/* Small iPhones: the chip has about 115 px, so a slightly smaller type keeps "N more bills" whole. */
@media (max-width: 400px) {
  .bh-chips .bh-chip {
    padding-inline: 0.45rem;
    font-size: 0.68rem;
  }
}
</style>
