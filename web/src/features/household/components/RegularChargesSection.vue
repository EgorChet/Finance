<template>
  <section id="card-bills" class="bx-section">
    <div class="bx-list-head">
      <h3>
        {{ t("Bills on your card") }}
        <span v-if="setAsideTotal > 0" class="bx-list-total">{{ t("{amount} set aside now", { amount: formatIlsWhole(setAsideTotal) }) }}</span>
      </h3>
    </div>
    <InfoTip :text="billsNote" />
    <div v-if="!readonly && suggestions.length" class="rc-suggest">
      <p class="rc-suggest-title">{{ t("New regular bill?") }}</p>
      <div v-for="sg in suggestions" :key="sg.key" class="rc-suggest-row">
        <MerchantIcon :merchant-he="sg.merchant" category="Subscriptions" />
        <span class="bx-row-body">
          <span class="bx-row-top">
            <span class="bx-row-name">{{ tr(sg.name) }}</span>
            <span class="bx-row-amount">~{{ formatIlsWhole(sg.amount) }}</span>
          </span>
          <span class="bx-row-meta">
            <span>{{ t("{n} cycles in a row, around the {day}th", { n: sg.cycles, day: sg.day }) }}</span>
          </span>
        </span>
        <span class="rc-suggest-actions">
          <button type="button" class="btn btn-primary btn-sm" :disabled="saving" @click="answer(sg, true)">{{ t("Yes, set it aside") }}</button>
          <button type="button" class="btn btn-sm" :disabled="saving" @click="answer(sg, false)">{{ t("No, not regular") }}</button>
        </span>
      </div>
    </div>
    <AppLoader v-if="!ready" variant="list" :rows="4" title="Loading bills" />
    <div v-else class="bx-list">
      <component
        :is="readonly ? 'div' : 'button'"
        v-for="row in shownRows"
        :key="row.id"
        :type="readonly ? undefined : 'button'"
        class="bx-row"
        :class="{ 'bx-row--off': row.off }"
        :disabled="!readonly && saving"
        @click="!readonly && startEdit(row.id)"
      >
        <MerchantIcon :merchant-he="BILL_MARKS[row.id]?.he ?? row.merchant" :category="BILL_MARKS[row.id]?.category ?? (row.merchant ? 'Subscriptions' : 'Housing')" />
        <span class="bx-row-body">
          <span class="bx-row-top">
            <span class="bx-row-name">{{ tr(row.name) }}</span>
            <span class="bx-row-amount">{{ row.exact ? "" : "~" }}{{ formatIlsWhole(row.amount) }}</span>
          </span>
          <span class="bx-row-meta">
            <span>{{ row.meta }}</span>
            <span v-if="row.pill" class="bx-status" :class="`bx-status--${row.pill.cls}`">{{ row.pill.label }}</span>
          </span>
        </span>
      </component>
      <button v-if="rows.length > BILLS_SHOWN" type="button" class="more-pill" :class="{ 'more-pill--open': showAllBills }" @click="showAllBills = !showAllBills">
        {{ showAllBills ? t("Show fewer") : t("Show all {n}", { n: rows.length }) }}
      </button>
    </div>

    <SheetEditor
      :open="!readonly && !!editing"
      :title="editingRule ? tr(editingRule.name) : ''"
      :subtitle="editingRule ? [rhythm(editingRule), editingBasis].filter(Boolean).join(' · ') : ''"
      save-label="Save"
      :busy="saving"
      :error="error"
      @save="saveEdit"
      @cancel="editing = null"
    >
      <template v-if="editing && editingRule">
        <label class="sheet-toggle-row">
          <span>{{ t("Set aside each cycle") }}</span>
          <ToggleSwitch v-model="editing.on" />
        </label>
        <label v-if="editing.on && canSkip" class="sheet-toggle-row">
          <span class="sheet-toggle-text">
            {{ t("Skip this cycle") }}
            <small>{{ t("Release the money until the next cycle. If it comes anyway, it is just charged.") }}</small>
          </span>
          <ToggleSwitch :model-value="editing.skip" @update:model-value="setSkip" />
        </label>
        <label v-if="editing.on && canDup" class="sheet-toggle-row">
          <span class="sheet-toggle-text">
            {{ t("Duplicate in this cycle") }}
            <small>{{ t("Set aside twice — e.g. a missed month catching up. Clears next cycle.") }}</small>
          </span>
          <ToggleSwitch :model-value="editing.dup" @update:model-value="setDup" />
        </label>
        <SheetAmountInput
          v-model="editing.amount"
          label="Amount"
          :placeholder="String(Math.round(editingEstimate * (editing.dup ? 2 : 1)))"
          :hint="t('Leave empty to use the learned amount (~{amount}).', { amount: formatIlsWhole(editingEstimate * (editing.dup ? 2 : 1)) })"
        />
        <label class="sheet-field">
          <span class="sheet-field__label">{{ t("Name for these charges") }}</span>
          <input v-model="editing.alias" class="input" type="text" maxlength="60" :placeholder="t('As the bank writes it')" />
          <span class="sheet-field__hint">{{ t("Shown in Transactions and Spending instead of the bank's wording, e.g. a barber you pay by BIT.") }}</span>
        </label>
      </template>
    </SheetEditor>
  </section>
</template>

<script setup lang="ts">
import { dateTag, t, tr } from "@/shared/i18n";
import AppLoader from "@/shared/components/AppLoader.vue";
import InfoTip from "@/shared/components/InfoTip.vue";
import MerchantIcon from "@/shared/components/MerchantIcon.vue";
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { computeLiveBudgetPlan } from "@/features/spending/utils/paceHealth";
import type { BudgetPlan } from "@core/spending/budgetPlan";
import type { ConfiguredCharge } from "@/features/household/utils/fixedCharges";
import type { ExtraCharge } from "@core/spending/extraCharges";
import { livingBudgetForMonth, normalizeLivingBudgetMonthTopup, normalizeLivingBudgetSegment } from "@/features/household/utils/livingBudget";
import {
  allRegularCharges,
  regularChargesForCycle,
  resolveRegularCharges,
  rulesCoveredByConfigured,
  type RegularChargeOverrides,
  type RegularChargeRule,
  type RegularChargeStatus,
} from "@core/spending/regularCharges";
import { suggestRegularCharges, type RegularSuggestion } from "@core/spending/regularSuggestions";
import { fetchReport, saveRegularCharges } from "@/shared/api/client";
import SheetAmountInput from "@/shared/components/SheetAmountInput.vue";
import SheetEditor from "@/shared/components/SheetEditor.vue";
import ToggleSwitch from "@/shared/components/ToggleSwitch.vue";
import { useAuthStore } from "@/shared/stores/auth";
import { invalidateAllDataCaches } from "@/shared/stores/invalidateCaches";
import { useHomeDataStore } from "@/features/home/stores/homeData";
import type { Transaction } from "@/shared/types";
import { referenceDate } from "@/shared/utils/appDate";
import { formatIlsWhole } from "@/shared/utils/format";
import {
  cycleStartForDate,
  findPartialMonth,
  getCycleRangeForStart,
  loadCycleDay,
  nextCycleTxsFromPreviousReport,
  previousCycleStart,
  sourceTxsForOpenCycle,
} from "@/features/spending/utils/pace";

const props = defineProps<{ readonly: boolean }>();
const emit = defineEmits<{ saved: [string]; monthly: [number]; plan: [BudgetPlan | null]; ready: [] }>();
/** True once the history is in and the plan is worked out: before that the amounts are guesses. */
const ready = ref(false);

/** Which brand mark / category icon each bill line shows (the name as it appears on the card). */
const BILL_MARKS: Record<string, { he?: string; category: string }> = {
  vaad: { he: "ועד הבית", category: "Housing" },
  chatgpt: { he: "OPENAI", category: "Subscriptions" },
  cursor: { he: "GROK XAI", category: "Subscriptions" },
  bezeq: { he: "בזק", category: "Subscriptions" },
  hot: { he: "הוט מובייל", category: "Subscriptions" },
  anthropic: { he: "ANTHROPIC", category: "Subscriptions" },
  apple: { he: "APPLE.COM", category: "Subscriptions" },
  evedge: { he: "אי.וי. אדג", category: "Transport" },
  hairdresser: { category: "Beauty & Personal Care" },
  nails: { category: "Nails" },
  arnona: { he: "עיריית נתניה", category: "Housing" },
  electricity: { he: "חברת החשמל", category: "Housing" },
  water: { he: "מי נתניה", category: "Housing" },
  gas: { he: "סופרגז", category: "Housing" },
};

const BILLS_SHOWN = 6;
const showAllBills = ref(false);

const auth = useAuthStore();
const homeData = useHomeDataStore();

const overrides = ref<RegularChargeOverrides>({});
const history = ref<Transaction[]>([]);
const cycleTxs = ref<Transaction[]>([]);
const cycle = ref<{ start: string; end: string; today: string } | null>(null);
const saving = ref(false);
const error = ref("");
const editing = ref<{ id: string; on: boolean; amount: number; alias: string; skip: boolean; dup: boolean } | null>(null);
const configured = ref<ConfiguredCharge[]>([]);
const extraCharges = ref<ExtraCharge[]>([]);
const budget = ref<number | null>(null);

/** Built-in bills plus the ones confirmed from suggestions. */
const allRules = computed(() => allRegularCharges(overrides.value));

/** Charges that keep coming and aren't on the list yet — offered for a yes / no. */
const suggestions = computed((): RegularSuggestion[] =>
  cycle.value
    ? suggestRegularCharges([...history.value, ...cycleTxs.value], {
        cycleStart: cycle.value.start,
        cycleDay: loadCycleDay(),
        overrides: overrides.value,
      })
    : [],
);

/** Bills you also entered under Budget → Recurring: counted there, not here. */
const covered = computed(() =>
  rulesCoveredByConfigured(allRules.value, configured.value.filter((c) => c.schedule !== "once")),
);

/** This cycle's plan — the same numbers the Spending screen shows. */
const plan = computed((): BudgetPlan | null => {
  if (!cycle.value || budget.value == null) return null;
  return computeLiveBudgetPlan({
    cycleTransactions: cycleTxs.value,
    cycleDay: loadCycleDay(),
    cycleStart: cycle.value.start,
    referenceDate: referenceDate(auth.isDemo, auth.demoAsOf),
    livingBudget: budget.value,
    history: history.value,
    configuredCharges: configured.value,
    regularCharges: overrides.value,
  });
});
watch(plan, (p) => emit("plan", p), { immediate: true });

function rhythm(rule: RegularChargeRule): string {
  if (rule.irregular) return t("Whenever it comes");
  return rule.everyMonths === 2 ? t("Every 2 months") : t("Every month");
}

function shortDate(iso: string): string {
  return new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString(dateTag(), { day: "numeric", month: "short" });
}

/** Status for every line, also the switched-off ones (so their amount still shows). */
const statuses = computed((): Map<string, RegularChargeStatus> => {
  if (!cycle.value) return new Map();
  const amountsOnly: RegularChargeOverrides = {};
  for (const [id, o] of Object.entries(overrides.value)) {
    if (o.amount || o.custom || o.skipCycle || o.dupCycle) {
      amountsOnly[id] = {
        ...(o.custom ? { custom: o.custom } : {}),
        ...(o.amount ? { amount: o.amount } : {}),
        ...(o.skipCycle ? { skipCycle: o.skipCycle } : {}),
        ...(o.dupCycle ? { dupCycle: o.dupCycle } : {}),
      };
    }
  }
  const list = regularChargesForCycle(
    resolveRegularCharges(amountsOnly),
    cycleTxs.value,
    history.value,
    cycle.value.start,
    cycle.value.end,
    cycle.value.today,
  );
  return new Map(list.map((s) => [s.id, s]));
});

const billsNote = computed(() =>
  t("Bills due this cycle are set aside until they're charged; \"Next cycle\" ones aren't counted yet. Amounts are learned from your statements."),
);

const rows = computed(() =>
  allRules.value.map((rule) => {
    const s = statuses.value.get(rule.id);
    const off = !!overrides.value[rule.id]?.off;
    const amount = s?.amount ?? rule.defaultAmount;
    let pill: { label: string; cls: string } | null = null;
    let when = "";
    if (off) pill = { label: t("Off"), cls: "ended" };
    else if (covered.value.has(rule.id)) pill = { label: t("Counted in Recurring"), cls: "ended" };
    else if (s?.state === "posted") pill = { label: `${t("Charged")} ${s.date ? shortDate(s.date) : ""}`.trim(), cls: "active" };
    else if (s?.state === "due") {
      const doubled = !!cycle.value && overrides.value[rule.id]?.dupCycle === cycle.value.start;
      pill = {
        label: doubled ? t("Two · set aside") : s.late ? t("Late · set aside") : t("Set aside"),
        cls: "upcoming",
      };
      if (s.date) when = s.late ? t("was due {date}", { date: shortDate(s.date) }) : `≈ ${shortDate(s.date)}`;
    } else if (s?.state === "later" && s.date) {
      // Expected after this cycle ends: not set aside now.
      pill = { label: t("Next cycle"), cls: "ended" };
      when = t("next ≈ {date}", { date: shortDate(s.date) });
    }
    else if (s?.state === "skipped") {
      pill = { label: t("Skipped this cycle"), cls: "ended" };
    } else if (s?.state === "missed") {
      pill = { label: t("Didn't come · released"), cls: "ended" };
      if (s.date) when = t("was due {date}", { date: shortDate(s.date) });
    } else if (s?.state === "unknown" && !s.date) {
      pill = { label: t("Not on the card yet"), cls: "ended" };
    }
    // Where the amount comes from is written in the bill's own sheet: in the row it read like a date.
    const meta = [rhythm(rule), when].filter(Boolean).join(" · ");
    return {
      id: rule.id,
      name: rule.name,
      merchant: rule.merchant,
      amount,
      exact: s?.state === "posted" || rule.exactAmount != null || !!overrides.value[rule.id]?.amount,
      off: off || covered.value.has(rule.id),
      pill,
      meta,
    };
  }),
);

const shownRows = computed(() => (showAllBills.value ? rows.value : rows.value.slice(0, BILLS_SHOWN)));

const setAsideTotal = computed(() =>
  rows.value.reduce((sum, r) => {
    const s = statuses.value.get(r.id);
    return !r.off && s?.state === "due" ? sum + s.amount : sum;
  }, 0),
);

/** Average per month of the lines in use (2-monthly bills count half; never-seen ones skipped). */
const monthlyAverage = computed(() =>
  Math.round(
    allRules.value.reduce((sum, rule) => {
      if (overrides.value[rule.id]?.off || covered.value.has(rule.id)) return sum;
      const s = statuses.value.get(rule.id);
      if (!s || (s.state === "unknown" && !s.date && !rule.irregular)) return sum;
      return sum + s.amount / rule.everyMonths;
    }, 0),
  ),
);
watch(monthlyAverage, (v) => emit("monthly", v), { immediate: true });

const editingRule = computed(() => allRules.value.find((r) => r.id === editing.value?.id) ?? null);
/** What the set-aside amount is based on ("last charge", "usual of the last 3"); nothing once it is charged. */
const editingBasis = computed(() => {
  const s = editing.value ? statuses.value.get(editing.value.id) : undefined;
  return s && s.state !== "posted" && s.basis ? t("amount: {basis}", { basis: tr(s.basis) }) : "";
});
const editingEstimate = computed(() => {
  const id = editing.value?.id;
  if (!id) return 0;
  // The learned amount, ignoring a hand-set one.
  if (!cycle.value) return editingRule.value?.defaultAmount ?? 0;
  const rule = allRules.value.find((r) => r.id === id);
  if (!rule) return 0;
  const [s] = regularChargesForCycle([rule], cycleTxs.value, history.value, cycle.value.start, cycle.value.end, cycle.value.today);
  return s?.amount ?? rule.defaultAmount;
});

/** Skipping makes sense while the bill is waiting to be charged this cycle (or already skipped). */
const canSkip = computed(() => {
  const e = editing.value;
  if (!e || !cycle.value || e.dup) return false;
  const st = statuses.value.get(e.id)?.state;
  return st === "due" || st === "skipped" || e.skip;
});

/** Two charges this cycle (catch-up) — same window as skip, mutually exclusive. */
const canDup = computed(() => {
  const e = editing.value;
  if (!e || !cycle.value || e.skip) return false;
  const st = statuses.value.get(e.id)?.state;
  return st === "due" || st === "missed" || st === "later" || e.dup;
});

function setSkip(on: boolean) {
  if (!editing.value) return;
  editing.value = { ...editing.value, skip: on, dup: on ? false : editing.value.dup };
}

function setDup(on: boolean) {
  if (!editing.value) return;
  editing.value = { ...editing.value, dup: on, skip: on ? false : editing.value.skip };
}

function startEdit(id: string) {
  error.value = "";
  const o = overrides.value[id] ?? {};
  editing.value = {
    id,
    on: !o.off,
    amount: o.amount ?? 0,
    alias: o.alias ?? "",
    skip: !!cycle.value && o.skipCycle === cycle.value.start,
    dup: !!cycle.value && o.dupCycle === cycle.value.start,
  };
}

async function saveEdit() {
  const e = editing.value;
  if (!e) return;
  const next: RegularChargeOverrides = { ...overrides.value };
  const amount = e.amount > 0 ? Math.round(e.amount * 100) / 100 : null;
  // A confirmed bill keeps its entry (that entry is what makes it a bill).
  const custom = overrides.value[e.id]?.custom;
  const alias = e.alias.trim();
  // Skip / duplicate only hold for the cycle that is open now; saving always drops an old one.
  const skipCycle = e.skip && cycle.value ? cycle.value.start : null;
  const dupCycle = e.dup && cycle.value ? cycle.value.start : null;
  if (e.on && amount == null && !custom && !alias && !skipCycle && !dupCycle) delete next[e.id];
  else {
    next[e.id] = {
      ...(custom ? { custom } : {}),
      ...(e.on ? {} : { off: true }),
      ...(amount != null ? { amount } : {}),
      ...(alias ? { alias } : {}),
      ...(skipCycle ? { skipCycle } : {}),
      ...(dupCycle ? { dupCycle } : {}),
    };
  }
  saving.value = true;
  error.value = "";
  try {
    const res = await saveRegularCharges(next, auth.token || undefined);
    overrides.value = res.overrides;
    editing.value = null;
    invalidateAllDataCaches();
    emit("saved", t("Saved {name}", { name: editingRule.value ? tr(editingRule.value.name) : t("bill") }));
  } catch {
    error.value = t("Could not save — try again.");
  } finally {
    saving.value = false;
  }
}

/** Yes → it becomes a bill (set aside when due); no → not asked about again. */
async function answer(sg: RegularSuggestion, yes: boolean) {
  const next: RegularChargeOverrides = {
    ...overrides.value,
    [sg.key]: yes ? { custom: { name: sg.name, merchant: sg.merchant } } : { dismissed: true },
  };
  saving.value = true;
  try {
    const res = await saveRegularCharges(next, auth.token || undefined);
    overrides.value = res.overrides;
    invalidateAllDataCaches();
    emit("saved", yes ? t("Saved {name}", { name: tr(sg.name) }) : t("Okay, won't ask about {name} again", { name: tr(sg.name) }));
  } catch {
    emit("saved", t("Could not save — try again."));
  } finally {
    saving.value = false;
  }
}

async function loadCycle() {
  try {
    const bundle = await homeData.load(auth.isDemo, auth.token || undefined);
    overrides.value = bundle.regular_charges ?? {};
    configured.value = bundle.fixed_charges ?? [];
    extraCharges.value = bundle.extra_charges ?? [];
    history.value = bundle.report?.transactions ?? [];
    const cycleDay = loadCycleDay();
    const now = referenceDate(auth.isDemo, auth.demoAsOf);
    const start = cycleStartForDate(now, cycleDay);
    const { end } = getCycleRangeForStart(start, cycleDay);
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    cycle.value = { start, end, today };
    budget.value = livingBudgetForMonth(
      start.slice(0, 7),
      bundle.living_budget.segments.map(normalizeLivingBudgetSegment),
      (bundle.living_budget.month_topups || []).map(normalizeLivingBudgetMonthTopup),
      configured.value,
    );
    const partial = findPartialMonth(bundle.months, start, cycleDay);
    const prevPartial = findPartialMonth(bundle.months, previousCycleStart(start, cycleDay), cycleDay);
    const ownTxs = partial
      ? (await fetchReport(auth.isDemo, partial.key, auth.token || undefined)).transactions
      : history.value.filter((t) => t.date.slice(0, 10) >= start && t.date.slice(0, 10) <= end);
    const prevReport =
      prevPartial && prevPartial.key !== partial?.key
        ? await fetchReport(auth.isDemo, prevPartial.key, auth.token || undefined)
        : null;
    cycleTxs.value = sourceTxsForOpenCycle(
      start,
      ownTxs,
      nextCycleTxsFromPreviousReport(prevReport, start),
      extraCharges.value,
    );
  } catch (e) {
    // The list still shows with the usual amounts.
    console.warn("Bills on your card: could not load history", e);
  }
}

/** The budget, a recurring bill or an exclusion changed on this page: work the plan out again. */
let reloading: Promise<void> = Promise.resolve();
function reload(): Promise<void> {
  reloading = reloading.then(loadCycle);
  return reloading;
}
defineExpose({ reload });

onMounted(async () => {
  await reload();
  // Let the plan watcher emit first, then tell the page the numbers are settled.
  await nextTick();
  ready.value = true;
  emit("ready");
});

void props;
</script>

<style scoped>
.rc-suggest {
  margin-bottom: 0.75rem;
  padding: 0.75rem;
  border: 1px solid var(--border, rgba(127, 127, 127, 0.25));
  border-radius: 14px;
}
.rc-suggest-title {
  margin: 0 0 0.5rem;
  font-weight: 600;
}
.rc-suggest-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem 0.75rem;
  align-items: flex-start;
}
.rc-suggest-row .bx-row-body {
  flex: 1 1 0;
  min-width: 0;
}
.rc-suggest-row + .rc-suggest-row {
  margin-top: 0.75rem;
}
.rc-suggest-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.5rem;
  flex: 1 0 100%;
}
.rc-suggest-actions .btn {
  min-width: 0;
  min-height: 42px;
  padding-inline: 0.5rem;
  font-size: 0.88rem;
  white-space: nowrap;
}
</style>
