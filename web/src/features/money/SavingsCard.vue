<template>
  <section class="sv">
    <!-- Nothing is shown until every part has answered: a half-counted total is a wrong total. -->
    <AppLoader v-if="!settled" variant="card" title="Counting your savings" />

    <template v-else-if="card">
      <!-- The details are the payslips month by month, so without payslips there is nothing to open. -->
      <component :is="payslips.length ? 'button' : 'div'" :type="payslips.length ? 'button' : undefined" class="sv-hero" :class="{ 'sv-hero--tap': payslips.length }" @click="payslips.length && openDetail('all')">
        <span class="sv-label">{{ t("Savings in total") }}</span>
        <span class="sv-big">{{ formatIlsWhole(card.totalIls) }}<span v-if="payslips.length" class="sv-chev" aria-hidden="true">›</span></span>
        <span v-if="card.yearTotal > 0 || card.marketIls != null" class="sv-chips">
          <span v-if="card.yearTotal > 0" class="sv-chip">{{ t("Put aside this year") }} +{{ formatIlsWhole(card.yearTotal) }}</span>
          <span v-if="card.marketIls != null" class="sv-chip" :class="card.marketIls < 0 ? 'is-down' : ''">{{ t("Price change this year") }} {{ signedIls(card.marketIls) }}</span>
        </span>
        <span v-if="card.totalYearIls != null" class="sv-sub sv-year-total">{{ t("Total this year") }}: <strong>{{ signedIls(card.totalYearIls) }}</strong></span>
        <span v-if="card.fundsNote" class="sv-sub">{{ card.fundsNote }}</span>
        <span v-if="payslipsFailed" class="sv-sub">{{ t("Without pension and study fund: the payslips didn't load") }}</span>
        <span v-if="card.partial" class="sv-sub">{{ t("Without crypto and stocks: no dollar rate yet") }}</span>

        <span class="sv-bar" aria-hidden="true">
          <span v-for="r in card.rows" :key="r.key" :style="{ flexGrow: r.ils, background: r.color }" />
        </span>
      </component>

      <div v-if="card.hasAllTime" class="seg sv-seg" role="tablist" :aria-label="t('Change')">
        <button type="button" role="tab" class="seg-btn" :class="{ 'seg-btn--on': period === 'ytd' }" :aria-selected="period === 'ytd'" @click="period = 'ytd'">{{ t("This year") }}</button>
        <button type="button" role="tab" class="seg-btn" :class="{ 'seg-btn--on': period === 'all' }" :aria-selected="period === 'all'" @click="period = 'all'">{{ t("All time") }}</button>
      </div>

      <ul class="sv-rows">
        <li v-for="r in card.rows" :key="r.key">
         <component :is="r.detail ? 'button' : 'div'" :type="r.detail ? 'button' : undefined" class="sv-row" :class="{ 'sv-row--tap': r.detail }" @click="r.detail && openDetail(r.detail)">
          <span class="sv-icon" :style="{ '--c': r.color }">
            <img v-if="r.logo" :src="r.logo" alt="" width="26" height="26" />
            <MoneyIcon v-else :name="r.icon!" />
          </span>
          <span class="sv-body">
            <span class="sv-top">
              <span class="sv-name">{{ r.label }}</span>
              <strong class="sv-amount">{{ formatIlsWhole(r.ils) }}</strong>
            </span>
            <span class="sv-meta">
              <span>{{ r.sub }}</span>
              <span class="sv-end">
                <span v-if="r.change != null" class="sv-change" :class="r.change < 0 ? 'is-down' : 'is-up'">{{ changeLabel(r.change) }}</span>
                <span class="sv-pct">{{ r.pct }}%</span>
              </span>
            </span>
            <span v-if="r.note" class="sv-note">{{ r.note }}</span>
          </span>
          <span v-if="r.detail" class="sv-chev" aria-hidden="true">›</span>
         </component>
        </li>
      </ul>

      <button v-if="canEditInvested" type="button" class="sv-invested" @click="openInvested">
        <span class="sv-invested__text">
          <strong>{{ t("Put in") }}</strong>
          <span>{{ investedSummary }}</span>
        </span>
        <span class="sv-invested__edit">{{ t("Edit") }}</span>
      </button>

      <InfoTip label="What this is" :text="t('Funds are the sum of contributions from the payslips on file, not the account balance: returns, fees and money saved before the first payslip are not included. Crypto and stocks are valued at today\'s price and dollar rate. The change since 1 January is the price change, not your own return; the all-time change compares the value with the amount put in. The price change in shekels assumes the same amount of crypto and FXCN since 1 January and uses the dollar rate of that day.')" />
    </template>

    <FundSheet v-if="fundOpen" :open="fundOpen" :fund="fundKey" :title="fundTitle" :color="fundColor" :months="monthsList" @close="fundOpen = false" />
    <KaspaSheet :open="kaspaOpen" :holding-usd="kaspaQuote?.portfolio_usdt ?? null" @close="kaspaOpen = false" />

    <BottomSheet :open="investedOpen" :title="t('Put in')" @close="investedOpen = false">
      <p class="sv-invested__note">{{ t("What you put into crypto and stocks, in dollars. It sets the all-time change. Change it when you add money.") }}</p>
      <SheetAmountInput v-model="draftKas" label="Kaspa" currency="$" />
      <SheetAmountInput v-model="draftFxcn" label="FXCN" currency="$" />
      <p v-if="investedError" class="sv-invested__error">{{ investedError }}</p>
      <template #footer>
        <button type="button" class="btn btn-primary" :disabled="investedSaving" @click="saveInvested">
          {{ investedSaving ? t("Saving…") : t("Save") }}
        </button>
      </template>
    </BottomSheet>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useAuthStore } from "@/shared/stores/auth";
import { storeToRefs } from "pinia";
import { dateTag, t } from "@/shared/i18n";
import AppLoader from "@/shared/components/AppLoader.vue";
import BottomSheet from "@/shared/components/BottomSheet.vue";
import SheetAmountInput from "@/shared/components/SheetAmountInput.vue";
import { fetchInvestments, saveInvestments, type Investments } from "@/shared/api/client";
import InfoTip from "@/shared/components/InfoTip.vue";
import MoneyIcon from "@/features/money/MoneyIcon.vue";
import kaspaLogo from "@/assets/kaspa.png";
import { usePortfolioStore } from "@/shared/stores/portfolio";
import { formatIlsWhole, formatUsd } from "@/shared/utils/format";
import { friendlyError } from "@/shared/utils/friendlyError";
import { showToast } from "@/shared/composables/useToast";
import { savingsByMonth, savingsFromPayslips, type Payslip } from "@core/salary/payslip";
import FundSheet, { type FundKey } from "@/features/money/FundSheet.vue";
import KaspaSheet from "@/features/money/KaspaSheet.vue";

const props = defineProps<{ payslips: Payslip[]; payslipsReady: boolean; payslipsFailed?: boolean }>();
/** Which change the crypto and stock rows show: since 1 January, or since the money went in. */
const period = ref<"ytd" | "all">("ytd");
const portfolio = usePortfolioStore();
const { kaspaQuote, fxcnQuote, marketSnapshot, ready: quotesReady } = storeToRefs(portfolio);

/** The dollar rate straight from the public rates service, for when the app's own snapshot has none. */
const fallbackRate = ref(0);
const rateChecked = ref(false);
watch(
  quotesReady,
  async (ready) => {
    if (!ready || (marketSnapshot.value?.usd_ils ?? 0) > 0) {
      if (ready) rateChecked.value = true;
      return;
    }
    try {
      const res = await fetch("https://api.frankfurter.dev/v1/latest?base=USD&symbols=ILS");
      const rate = ((await res.json()) as { rates?: { ILS?: number } }).rates?.ILS;
      if (typeof rate === "number" && rate > 0) fallbackRate.value = rate;
    } catch {
      /* no rate: the card says so */
    } finally {
      rateChecked.value = true;
    }
  },
  { immediate: true },
);

/** A quote that failed earlier (a sleeping server) is asked for again before the card shows its total. */
const auth = useAuthStore();

// ── What the owner put in (dollars): shown and edited here, so nobody has to change it by hand ──
const canEditInvested = computed(() => !auth.isDemo && auth.canEditBudget);
const invested = ref<Investments | null>(null);
const investedOpen = ref(false);
const investedSaving = ref(false);
const investedError = ref("");
const draftKas = ref(0);
const draftFxcn = ref(0);
const usd0 = (n: number | null | undefined) => (n ? formatUsd(n, 0) : "—");
const investedSummary = computed(() => `Kaspa ${usd0(invested.value?.kaspa_usd)} · FXCN ${usd0(invested.value?.fxcn_usd)}`);

async function loadInvested() {
  if (!canEditInvested.value) return;
  try {
    invested.value = await fetchInvestments(auth.token || undefined);
  } catch {
    /* the row just stays empty */
  }
}
async function openInvested() {
  // Without the stored amounts the form would open on zeros, and saving it would wipe them.
  if (!invested.value) await loadInvested();
  if (!invested.value) {
    showToast(t("Couldn't load the saved amounts. Try again."));
    return;
  }
  draftKas.value = invested.value?.kaspa_usd ?? 0;
  draftFxcn.value = invested.value?.fxcn_usd ?? 0;
  investedError.value = "";
  investedOpen.value = true;
}
async function saveInvested() {
  investedSaving.value = true;
  investedError.value = "";
  try {
    // 0 or empty removes the amount.
    invested.value = await saveInvestments({ kaspa_usd: draftKas.value > 0 ? draftKas.value : null, fxcn_usd: draftFxcn.value > 0 ? draftFxcn.value : null }, auth.token || undefined);
    investedOpen.value = false;
    showToast(t("Saved"));
    void portfolio.refresh(false, auth.token || undefined, true); // the all-time change is recalculated from the new amounts
  } catch (e) {
    investedError.value = friendlyError(e);
  } finally {
    investedSaving.value = false;
  }
}
onMounted(() => void loadInvested());
const retrying = ref(false);
onMounted(async () => {
  if (!quotesReady.value || (kaspaQuote.value && fxcnQuote.value && marketSnapshot.value)) return;
  retrying.value = true;
  try {
    await portfolio.refresh(auth.isDemo, auth.token || undefined, true);
  } finally {
    retrying.value = false;
  }
});

/** The dollar rate on the last day of last year: the start of the year is priced the way the total is. */
const startRate = ref(0);
const startRateChecked = ref(false);
watch(
  quotesReady,
  async (ready) => {
    if (!ready || startRateChecked.value) return;
    try {
      const res = await fetch(`https://api.frankfurter.dev/v1/${new Date().getFullYear() - 1}-12-31?base=USD&symbols=ILS`);
      const rate = ((await res.json()) as { rates?: { ILS?: number } }).rates?.ILS;
      if (typeof rate === "number" && rate > 0) startRate.value = rate;
    } catch {
      /* no start rate: the price change in shekels is simply not shown */
    } finally {
      startRateChecked.value = true;
    }
  },
  { immediate: true },
);

const settled = computed(
  () => props.payslipsReady && quotesReady.value && rateChecked.value && startRateChecked.value && !retrying.value,
);

// ── Details: tap a row (or the total) to see how it grew, month by month, or the price chart ──
const fundOpen = ref(false);
const kaspaOpen = ref(false);
const fundKey = ref<FundKey>("pension");
const monthsList = computed(() => savingsByMonth(props.payslips));
const FUND_COLORS: Record<FundKey, string> = { all: "#ffcf3f", pension: "#8b7cff", pitzuim: "#2dd4bf", study: "#fbbf24" };
const fundColor = computed(() => FUND_COLORS[fundKey.value]);
const fundTitle = computed(() => ({ all: t("Put aside from payslips"), pension: t("Pension"), pitzuim: t("Pitzuim"), study: t("Study fund") })[fundKey.value]);
function openDetail(d: FundKey | "kaspa") {
  if (d === "kaspa") kaspaOpen.value = true;
  else {
    fundKey.value = d;
    fundOpen.value = true;
  }
}

const signedIls = (v: number) => `${v < 0 ? "−" : "+"}${formatIlsWhole(Math.abs(v))}`;

/** "since" needs the genitive in Russian ("с января 2025"), so take the month from a full date and drop the day. */
const monthLabel = (p: Payslip) => {
  const tag = dateTag();
  const d = new Date(p.year, p.month - 1, 1);
  if (!tag.startsWith("ru")) return d.toLocaleDateString(tag, { month: "long", year: "numeric" }).toLowerCase();
  return d.toLocaleDateString(tag, { day: "numeric", month: "long", year: "numeric" }).replace(/^\d+\s*/, "").replace(/\s*г\.$/, "");
};

interface Row {
  key: string;
  label: string;
  sub: string;
  ils: number;
  pct: number;
  color: string;
  icon?: "pension" | "pitzuim" | "study" | "stocks";
  /** What a tap on the row opens. */
  detail?: FundKey | "kaspa";
  logo?: string;
  /** Price change since 1 January, in percent. Only where the app knows the starting price. */
  change?: number;
  /** A line under the row, e.g. that the price is frozen. */
  note?: string;
}

/** "+12,5% с нач. года" / "−40,4% за всё время" */
/** A fund whose latest price is older than this has stopped publishing: its price is frozen, not live. */
const FROZEN_AFTER_DAYS = 10;
const frozenNote = (navDate?: string) => {
  if (!navDate) return undefined;
  const day = new Date(`${navDate}T00:00:00`);
  if (Number.isNaN(day.getTime()) || Date.now() - day.getTime() < FROZEN_AFTER_DAYS * 86_400_000) return undefined;
  const date = day.toLocaleDateString(dateTag(), { day: "numeric", month: "long" });
  return t("frozen · price on {date}", { date });
};

const changeLabel = (pct: number) =>
  `${pct < 0 ? "−" : "+"}${Math.abs(pct).toLocaleString(dateTag(), { maximumFractionDigits: 1 })}% ${(period.value === "all" ? t("All time") : t("YTD")).toLowerCase()}`;

const card = computed(() => {
  const list = props.payslips;
  const f = savingsFromPayslips(list);
  const rate = marketSnapshot.value?.usd_ils || fallbackRate.value;
  const kasUsd = kaspaQuote.value?.portfolio_usdt ?? 0;
  const fxcnUsd = fxcnQuote.value?.portfolio_usd ?? 0;
  const partial = !(rate > 0) && (kasUsd > 0 || fxcnUsd > 0);
  const newest = list.reduce((y, p) => Math.max(y, p.year), 0);
  const oldest = list.length ? list.reduce((a, b) => (b.year * 12 + b.month < a.year * 12 + a.month ? b : a)) : null;
  const fundsNote = oldest && list.length ? t("From {n} payslips, since {month}", { n: list.length, month: monthLabel(oldest) }) : "";

  const rows: Omit<Row, "pct">[] = [];
  const pension = f.pensionEmployee + f.pensionEmployer;
  if (pension > 0) {
    rows.push({ key: "pension", label: t("Pension"), ils: pension, color: "#8b7cff", icon: "pension", detail: "pension",
      sub: `${t("You")} ${formatIlsWhole(f.pensionEmployee)} · ${t("Employer")} ${formatIlsWhole(f.pensionEmployer)}` });
  }
  if (f.severance > 0) {
    rows.push({ key: "pitzuim", label: t("Pitzuim"), ils: f.severance, color: "#2dd4bf", icon: "pitzuim", detail: "pitzuim",
      sub: t("Employer") });
  }
  const study = f.studyFundEmployee + f.studyFundEmployer;
  if (study > 0) {
    rows.push({ key: "study", label: t("Study fund"), ils: study, color: "#fbbf24", icon: "study", detail: "study",
      sub: `${t("You")} ${formatIlsWhole(f.studyFundEmployee)} · ${t("Employer")} ${formatIlsWhole(f.studyFundEmployer)}` });
  }
  if (kasUsd > 0 && rate > 0) {
    rows.push({ key: "kaspa", label: t("Crypto (Kaspa)"), ils: kasUsd * rate, color: "#49eacb", logo: kaspaLogo, detail: "kaspa", sub: formatUsd(kasUsd, 0),
      change: period.value === "all" ? kaspaQuote.value?.all_time_pct : kaspaQuote.value?.year_change_pct });
  }
  if (fxcnUsd > 0 && rate > 0) {
    rows.push({ key: "fxcn", label: t("Stocks (FXCN)"), ils: fxcnUsd * rate, color: "#4fc3ff", icon: "stocks", sub: formatUsd(fxcnUsd, 0),
      change: period.value === "all" ? fxcnQuote.value?.all_time_pct : fxcnQuote.value?.year_change_pct,
      note: frozenNote(fxcnQuote.value?.nav_date) });
  }
  const totalIls = rows.reduce((s, r) => s + r.ils, 0);
  if (totalIls <= 0) return null;

  // Price change this year in shekels: the holdings now against the same holdings at last year's close,
  // each at its own dollar rate. Shown only when every holding has its start price: a half count is a wrong count.
  const kq = kaspaQuote.value;
  const fq = fxcnQuote.value;
  const kasStart = kq?.year_open_usdt != null ? kq.balance_kas * kq.year_open_usdt : null;
  const fxStart = fq?.year_open_nav_usd != null ? fq.lots * fq.year_open_nav_usd : null;
  const hasKas = kasUsd > 0;
  const hasFx = fxcnUsd > 0;
  const startsKnown = (hasKas || hasFx) && (!hasKas || kasStart != null) && (!hasFx || fxStart != null) && rate > 0 && startRate.value > 0;
  const marketIls = startsKnown
    ? (kasUsd + fxcnUsd) * rate - ((hasKas ? (kasStart as number) : 0) + (hasFx ? (fxStart as number) : 0)) * startRate.value
    : null;
  const yearTotal = savingsFromPayslips(list.filter((p) => p.year === newest)).total;
  // The payslips must be of this calendar year, or the two parts would cover different periods.
  const totalYearIls = marketIls != null && newest === new Date().getFullYear() && yearTotal > 0 ? yearTotal + marketIls : null;
  return {
    partial,
    fundsNote,
    totalIls,
    hasAllTime: kaspaQuote.value?.all_time_pct != null || fxcnQuote.value?.all_time_pct != null,
    yearTotal,
    marketIls,
    totalYearIls,
    rows: rows.map((r) => ({ ...r, pct: Math.round((r.ils / totalIls) * 100) })) as Row[],
  };
});
</script>

<style scoped>
.sv {
  display: grid;
  gap: 0.9rem;
  min-width: 0;
}
.sv-hero {
  display: block;
  width: 100%;
  border: 0;
  color: inherit;
  font: inherit;
  text-align: left;
  padding: 1.2rem 1.2rem 1.1rem;
  border-radius: 24px;
  background: var(--hero-neutral);
}
.sv-label {
  display: block;
  margin: 0;
  font-size: 0.82rem;
  color: var(--text-muted);
}
.sv-big {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin: 0.15rem 0 0.4rem;
  font-size: 2.4rem;
  font-weight: 750;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
}
.sv-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin: 0 0 0.8rem;
}
.sv-chip.is-down {
  background: color-mix(in srgb, var(--danger) 18%, transparent);
  color: var(--danger);
}
.sv-year-total strong {
  color: var(--text);
}
.sv-chip {
  display: inline-block;
  margin: 0;
  padding: 0.2rem 0.65rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--success) 18%, transparent);
  color: var(--success);
  font-size: 0.8rem;
  font-weight: 650;
}
.sv-sub {
  display: block;
  margin: 0 0 0.6rem;
  font-size: 0.82rem;
  color: var(--text-faint);
}
.sv-bar {
  display: flex;
  gap: 3px;
  height: 10px;
  border-radius: 999px;
  overflow: hidden;
}
.sv-bar span {
  min-width: 4px;
}
.sv-rows {
  list-style: none;
  margin: 0;
  padding: 0 0.85rem;
  border-radius: 20px;
  background: var(--surface);
}
.sv-row {
  width: 100%;
  background: none;
  border: 0;
  color: inherit;
  font: inherit;
  text-align: left;
  display: flex;
  align-items: center;
  gap: 0.8rem;
  padding: 0.8rem 0.1rem;
}
li + li > .sv-row {
  border-top: 1px solid var(--border);
}
.sv-row--tap,
.sv-hero--tap {
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.sv-row--tap:active,
.sv-hero--tap:active {
  opacity: 0.7;
}
.sv-chev {
  flex: none;
  color: var(--text-muted);
  font-size: 1.4rem;
  font-weight: 400;
}
.sv-icon {
  flex: none;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--c) 18%, transparent);
  color: var(--c);
}
.sv-icon img {
  border-radius: 50%;
}
.sv-body {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: 0.15rem;
}
.sv-top,
.sv-meta {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 0.75rem;
}
.sv-name {
  font-weight: 600;
}
.sv-amount {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.sv-meta {
  font-size: 0.8rem;
  color: var(--text-muted);
}
.sv-note {
  display: block;
  margin-top: 0.15rem;
  font-size: 0.75rem;
  color: var(--text-faint);
}
.sv-seg {
  margin: 0;
}
.sv-end {
  display: inline-flex;
  align-items: baseline;
  gap: 0.6rem;
}
.sv-change {
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}
.sv-change.is-up {
  color: var(--success);
}
.sv-change.is-down {
  color: var(--danger);
}
.sv-pct {
  font-variant-numeric: tabular-nums;
  color: var(--text-faint);
}
.sv-invested {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  width: 100%;
  min-height: 56px;
  padding: 0.6rem 1rem;
  border: 0;
  border-radius: 16px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.sv-invested__text {
  display: grid;
  gap: 0.1rem;
  min-width: 0;
}

.sv-invested__text span {
  font-size: 0.82rem;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}

.sv-invested__edit {
  flex: none;
  color: var(--accent);
  font-weight: 600;
  font-size: 0.88rem;
}

.sv-invested__note {
  margin: 0 0 0.9rem;
  font-size: 0.85rem;
  line-height: 1.4;
  color: var(--text-muted);
}

.sv-invested__error {
  margin: 0.4rem 0 0;
  color: var(--danger);
  font-size: 0.85rem;
}
</style>
