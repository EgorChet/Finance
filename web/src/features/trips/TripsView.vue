<template>
  <!-- Transactions → Trips: one row per trip to compare them, then a trip's charges by category. -->
  <div class="trips">
    <AppLoader v-if="loading" :title="t('Loading trips')" :subtitle="t('Fetching your statement history')" />
    <p v-else-if="error" class="browse-error">{{ error }}</p>

    <template v-else-if="openTrip && openSummary">
      <button type="button" class="trips-back" @click="closeTrip">‹ {{ t("All trips") }}</button>
      <section class="find-summary">
        <div class="trips-head">
          <TripAvatar :photo="tripsStore.photos[openTrip.id]" large />
          <div class="trips-head-text">
            <p class="find-summary-label">{{ openTrip.name }} · {{ datesLabel(openTrip) }}</p>
            <p class="find-summary-total">{{ totalLabel(openSummary) }}</p>
            <p class="find-summary-meta">
              {{ t("{n} {n|charge|charges}", { n: openSummary.count }) }}
              <template v-if="openSummary.pending"> · {{ t("{n} not posted yet", { n: openSummary.pending }) }}</template>
            </p>
          </div>
        </div>
        <button v-if="canEdit" type="button" class="btn btn-edit trips-edit" @click="editTrip(openTrip)">{{ t("Edit trip") }}</button>
      </section>

      <ul v-if="openSummary.categories.length > 1 || openSummary.tourism.length" class="pd-cats find-cats trips-cats">
        <li v-for="row in openSummary.categories" :key="row.category">
          <div class="pd-cat">
            <CategoryIcon :category="row.category" />
            <span class="pd-cat-body">
              <span class="pd-cat-top">
                <span class="pd-cat-name">{{ catName(row.category) }}</span>
                <b>{{ formatIlsWhole(row.total) }}</b>
              </span>
              <span class="pd-cat-track"><span :style="{ width: `${barPct(row.total, openSummary.categories[0]?.total ?? 0)}%` }" /></span>
              <span class="pd-cat-meta">
                <span>{{ t("{n} {n|charge|charges}", { n: row.count }) }}</span>
              </span>
            </span>
          </div>
          <TourismBreakdown v-if="row.category === TOURISM" :rows="openSummary.tourism" />
        </li>
      </ul>

      <p v-if="!openTxs.length" class="find-empty">{{ t("No charges in these days yet.") }}</p>
      <TransactionList
        v-else
        class="find-list"
        :transactions="openTxs"
        title=""
        show-category
        :default-limit="30"
        :adjustable="canEdit"
        :adjusting-key="adjustingKey"
        @adjust="adjustTransaction"
      />
      <p v-if="canEdit" class="trips-hint">
        {{ t("Tap a charge to take it out of the trip. A flight or hotel paid earlier: open it in Charges and add it to the trip.") }}
      </p>
    </template>

    <template v-else>
      <button v-if="canEdit" type="button" class="btn btn-primary trips-new" @click="newTrip">{{ t("New trip") }}</button>
      <p v-if="!rows.length" class="find-empty">
        {{ t("No trips yet. Give a trip its dates: charges from those days in Tourism, in a foreign currency or on a second card go in by themselves.") }}
      </p>
      <ul v-else class="pd-cats find-cats">
        <li v-for="row in rows" :key="row.trip.id">
          <button type="button" class="pd-cat find-cat" @click="openTripById(row.trip.id)">
            <TripAvatar :photo="tripsStore.photos[row.trip.id]" />
            <span class="pd-cat-body">
              <span class="pd-cat-top">
                <span class="pd-cat-name">{{ row.trip.name }}</span>
                <b>{{ totalLabel(row.summary) }}</b>
              </span>
              <span class="pd-cat-track"><span :style="{ width: `${barPct(row.summary.total, maxTotal)}%` }" /></span>
              <span class="pd-cat-meta">
                <span>{{ datesLabel(row.trip) }}</span>
                <span>{{ t("{n} {n|charge|charges}", { n: row.summary.count }) }}</span>
              </span>
            </span>
          </button>
        </li>
      </ul>
    </template>

    <SheetEditor
      :open="!!draft"
      :title="draft?.isNew ? 'New trip' : 'Edit trip'"
      :deletable="!!draft && !draft.isNew"
      delete-label="Delete trip"
      :busy="saving"
      :error="draftError"
      @save="saveDraft"
      @cancel="draft = null"
      @delete="deleteDraft"
    >
      <template v-if="draft">
        <TripPhotoField :key="draft.trip.id" ref="photoField" :photo="tripsStore.photos[draft.trip.id]" />
        <label class="sheet-field">
          <span class="sheet-field__label">{{ t("Trip name") }}</span>
          <input v-model="draft.name" class="input" maxlength="80" :placeholder="t('e.g. Italy 2026')" enterkeyhint="done" />
        </label>
        <label class="sheet-field">
          <span class="sheet-field__label">{{ t("First day") }}</span>
          <input v-model="draft.start" class="input" type="date" />
        </label>
        <label class="sheet-field">
          <span class="sheet-field__label">{{ t("Last day") }}</span>
          <input v-model="draft.end" class="input" type="date" :min="draft.start" />
        </label>
      </template>
    </SheetEditor>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { catName, t } from "@/shared/i18n";
import AppLoader from "@/shared/components/AppLoader.vue";
import CategoryIcon from "@/shared/components/CategoryIcon.vue";
import SheetEditor from "@/shared/components/SheetEditor.vue";
import TourismBreakdown from "@/shared/components/TourismBreakdown.vue";
import TransactionList from "@/shared/components/TransactionList.vue";
import { useAuthStore } from "@/shared/stores/auth";
import { useHomeDataStore } from "@/features/home/stores/homeData";
import { useAllReportStore } from "@/shared/stores/allReport";
import { useAdjustmentsDataStore } from "@/shared/stores/viewData";
import { invalidateSpendingDataCaches } from "@/shared/stores/invalidateCaches";
import { onSpendingRefresh } from "@/features/spending/composables/useSpendingRefresh";
import { cycleStartForDate, loadCycleDay, withOpenCycleExtraCharges } from "@/features/spending/utils/pace";
import { referenceDate } from "@/shared/utils/appDate";
import { formatDate, formatIlsWhole, formatTransactionDate } from "@/shared/utils/format";
import { friendlyError } from "@/shared/utils/friendlyError";
import { showToast } from "@/shared/composables/useToast";
import { confirm } from "@/shared/composables/useConfirm";
import { adjustCharge } from "@/shared/composables/useAdjustCharge";
import { upsertAdjustment } from "@/shared/api/client";
import { transactionKey } from "@/shared/utils/transactionKey";
import type { Transaction } from "@/shared/types";
import { newTripId, normalizeTrip, tripSummary, tripTransactions, type Trip, type TripSummary } from "@core/spending/trips";
import { TOURISM } from "@core/spending/tourism";
import TripAvatar from "./components/TripAvatar.vue";
import TripPhotoField from "./components/TripPhotoField.vue";
import { useTripsStore } from "./stores/trips";

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const homeData = useHomeDataStore();
const allReport = useAllReportStore();
const tripsStore = useTripsStore();
const adjustmentsData = useAdjustmentsDataStore();

const canEdit = computed(() => !auth.readOnly);
const loading = ref(true);
const error = ref("");
const transactions = ref<Transaction[]>([]);
const adjustingKey = ref<string | null>(null);

const rows = computed(() =>
  tripsStore.trips.map((trip) => ({ trip, summary: tripSummary(trip, transactions.value) })),
);
const maxTotal = computed(() => Math.max(0, ...rows.value.map((r) => r.summary.total)));

/** `?trip=<id>` opens one trip, so the phone's back gesture returns to the list. */
const openTrip = computed(() => {
  const id = typeof route.query.trip === "string" ? route.query.trip : "";
  return id ? (tripsStore.trips.find((trip) => trip.id === id) ?? null) : null;
});
const openSummary = computed<TripSummary | null>(() => (openTrip.value ? tripSummary(openTrip.value, transactions.value) : null));
const openTxs = computed(() => (openTrip.value ? tripTransactions(openTrip.value, transactions.value) : []));

function openTripById(id: string) {
  void router.push({ name: "browse", query: { view: "trips", trip: id } });
}

function closeTrip() {
  void router.replace({ name: "browse", query: { view: "trips" } });
}

function barPct(value: number, max: number): number {
  if (max <= 0 || value <= 0) return 0;
  return Math.max(2, Math.round((value / max) * 100));
}

/** "~" while some shekel amounts are still the bank's estimate. */
function totalLabel(summary: TripSummary): string {
  return `${summary.pending ? "~" : ""}${formatIlsWhole(summary.total)}`;
}

function datesLabel(trip: Trip): string {
  if (trip.start === trip.end) return formatTransactionDate(trip.start);
  return `${formatDate(trip.start)} – ${formatTransactionDate(trip.end)}`;
}

// ── New / edit trip ──
type Draft = { isNew: boolean; trip: Trip; name: string; start: string; end: string };
const draft = ref<Draft | null>(null);
const draftError = ref("");
const saving = ref(false);
const photoField = ref<InstanceType<typeof TripPhotoField> | null>(null);

function todayIso(): string {
  const d = referenceDate(auth.isDemo, auth.demoAsOf);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function newTrip() {
  const day = todayIso();
  const trip: Trip = { id: newTripId(), name: "", start: day, end: day, include: [], exclude: [] };
  draft.value = { isNew: true, trip, name: "", start: day, end: day };
  draftError.value = "";
}

function editTrip(trip: Trip) {
  draft.value = { isNew: false, trip, name: trip.name, start: trip.start, end: trip.end };
  draftError.value = "";
}

async function saveDraft() {
  const d = draft.value;
  if (!d || saving.value) return;
  const trip = normalizeTrip({ ...d.trip, name: d.name, start: d.start, end: d.end });
  if (typeof trip === "string") {
    draftError.value = t(trip);
    return;
  }
  saving.value = true;
  draftError.value = "";
  try {
    const photo = photoField.value?.change();
    await tripsStore.save(trip, auth.token || undefined);
    if (photo !== undefined) await tripsStore.savePhoto(trip.id, photo, auth.token || undefined);
    draft.value = null;
    showToast(t("Saved"), undefined, 2500);
    if (d.isNew) openTripById(trip.id);
  } catch (e) {
    draftError.value = friendlyError(e);
  } finally {
    saving.value = false;
  }
}

async function deleteDraft() {
  const d = draft.value;
  if (!d || d.isNew || saving.value) return;
  const ok = await confirm({
    title: t("Delete trip?"),
    message: t("{name} goes away. Its charges stay in your spending.", { name: d.trip.name }),
    confirmLabel: t("Delete"),
    tone: "danger",
  });
  if (!ok) return;
  saving.value = true;
  try {
    await tripsStore.remove(d.trip.id, auth.token || undefined);
    draft.value = null;
    closeTrip();
  } catch (e) {
    draftError.value = friendlyError(e);
  } finally {
    saving.value = false;
  }
}

// ── Charges: every statement, plus the open cycle's second-card charges ──
async function load(options: { background?: boolean } = {}) {
  const demo = auth.isDemo;
  const token = auth.token || undefined;
  if (!options.background) error.value = "";
  // Not waited for, and no error of its own: without photos the trips show their icon.
  void tripsStore.loadPhotos(demo, token).catch(() => undefined);
  try {
    const [bundle, report] = await Promise.all([
      homeData.load(demo, token),
      allReport.load(demo, token),
      tripsStore.load(demo, token, options.background),
    ]);
    const cycleDay = loadCycleDay();
    transactions.value = withOpenCycleExtraCharges(
      [...report.transactions],
      bundle.extra_charges ?? [],
      bundle.months,
      cycleStartForDate(referenceDate(demo, auth.demoAsOf), cycleDay),
      cycleDay,
    );
  } catch (e) {
    if (!options.background) error.value = friendlyError(e);
  } finally {
    loading.value = false;
  }
}

async function adjustTransaction(tx: Transaction) {
  if (auth.readOnly) return;
  const result = await adjustCharge({ transaction: tx, currentReimbursement: tx.reimbursement, note: tx.reimbursement_note });
  if (!result) return;
  adjustingKey.value = transactionKey(tx);
  try {
    await upsertAdjustment({ transaction: tx, reimbursement: result.reimbursement, note: result.note }, auth.token || undefined);
    adjustmentsData.invalidate();
    invalidateSpendingDataCaches();
    showToast(t("Saved"), undefined, 2500);
    await load({ background: true });
  } catch (e) {
    showToast(friendlyError(e));
  } finally {
    adjustingKey.value = null;
  }
}

let stopRefresh: (() => void) | undefined;
onMounted(() => {
  void load();
  // A category change or split from the charge sheet reloads the charges.
  stopRefresh = onSpendingRefresh(() => void load({ background: true }));
});
onUnmounted(() => stopRefresh?.());
</script>
