<template>
  <!-- Transactions → Trips: one row per trip to compare them, then a trip's charges by category. -->
  <div class="trips">
    <AppLoader v-if="loading" :title="t('Loading trips')" :subtitle="t('Fetching your statement history')" />
    <p v-else-if="error" class="browse-error">{{ error }}</p>

    <template v-else-if="openTrip && openSummary">
      <div class="trips-bar">
        <button type="button" class="trips-back" @click="closeTrip">‹ {{ t("All trips") }}</button>
        <button v-if="canEdit" type="button" class="btn btn-edit trips-edit" :aria-label="t('Edit trip')" @click="editTrip(openTrip)">{{ t("Edit") }}</button>
      </div>
      <section class="find-summary trips-head">
        <button v-if="openPhoto" type="button" class="trips-head-photo" :aria-label="t('Open the photo')" @click="photoOpen = true">
          <TripAvatar :photo="openPhoto" large />
        </button>
        <TripAvatar v-else large />
        <div class="trips-head-text">
          <h3 class="trips-head-name">{{ openTrip.name }}</h3>
          <p class="find-summary-total">{{ tripTotalLabel(openSummary) }}</p>
          <p class="find-summary-meta">{{ tripDatesLabel(openTrip) }}</p>
          <p class="find-summary-meta">
            {{ t("{n} {n|charge|charges}", { n: openSummary.count }) }}
            <template v-if="openSummary.pending"> · {{ t("{n} not posted yet", { n: openSummary.pending }) }}</template>
          </p>
        </div>
      </section>
      <TripPhotoViewer v-if="openPhoto" :open="photoOpen" :photo="openPhoto" :name="openTrip.name" @close="photoOpen = false" />

      <p v-if="!openTxs.length" class="find-empty">{{ t("No charges in these days yet.") }}</p>
      <template v-else>
        <div class="seg" role="tablist" :aria-label="t('Charges')">
          <button type="button" role="tab" class="seg-btn" :class="{ 'seg-btn--on': !byDay }" :aria-selected="!byDay" @click="byDay = false">{{ t("By category") }}</button>
          <button type="button" role="tab" class="seg-btn" :class="{ 'seg-btn--on': byDay }" :aria-selected="byDay" @click="byDay = true">{{ t("By day") }}</button>
        </div>
        <!-- Kept while the days are shown, so the rows opened before stay open. -->
        <TripCategories
          v-show="!byDay"
          :key="openTrip.id"
          :transactions="openTxs"
          :total="openSummary.total"
          :adjustable="canEdit"
          :adjusting-key="adjustingKey"
          @adjust="adjustTransaction"
        />
        <TransactionList
          v-if="byDay"
          class="find-list"
          :transactions="openTxs"
          title=""
          show-category
          :default-limit="30"
          :adjustable="canEdit"
          :adjusting-key="adjustingKey"
          @adjust="adjustTransaction"
        />
      </template>
      <p v-if="canEdit" class="trips-hint">
        {{ t("Tap a charge to take it out of the trip. A flight or hotel paid earlier: open it in Charges and add it to the trip.") }}
      </p>
    </template>

    <template v-else>
      <button v-if="canEdit" type="button" class="btn trips-new" :class="rows.length ? 'btn-edit' : 'btn-primary'" @click="newTrip">{{ t("New trip") }}</button>
      <p v-if="!rows.length" class="find-empty">
        {{ t("No trips yet. Give a trip its dates: charges from those days in Tourism, in a foreign currency or on a second card go in by themselves.") }}
      </p>
      <ul v-else class="trip-cards">
        <li v-for="row in rows" :key="row.trip.id">
          <TripCard
            :trip="row.trip"
            :summary="row.summary"
            :photo="tripsStore.photos[row.trip.id]"
            :bar-pct="rows.length > 1 ? barPct(row.summary.total, maxTotal) : null"
            @click="openTripById(row.trip.id)"
          />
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
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { t } from "@/shared/i18n";
import AppLoader from "@/shared/components/AppLoader.vue";
import SheetEditor from "@/shared/components/SheetEditor.vue";
import TransactionList from "@/shared/components/TransactionList.vue";
import { useAuthStore } from "@/shared/stores/auth";
import { useHomeDataStore } from "@/features/home/stores/homeData";
import { useAllReportStore } from "@/shared/stores/allReport";
import { useAdjustmentsDataStore } from "@/shared/stores/viewData";
import { invalidateSpendingDataCaches } from "@/shared/stores/invalidateCaches";
import { onSpendingRefresh } from "@/features/spending/composables/useSpendingRefresh";
import { cycleStartForDate, loadCycleDay, withOpenCycleExtraCharges } from "@/features/spending/utils/pace";
import { referenceDate } from "@/shared/utils/appDate";
import { friendlyError } from "@/shared/utils/friendlyError";
import { showToast } from "@/shared/composables/useToast";
import { confirm } from "@/shared/composables/useConfirm";
import { adjustCharge } from "@/shared/composables/useAdjustCharge";
import { upsertAdjustment } from "@/shared/api/client";
import { transactionKey } from "@/shared/utils/transactionKey";
import type { Transaction } from "@/shared/types";
import { newTripId, normalizeTrip, tripSummary, tripTransactions, type Trip, type TripSummary } from "@core/spending/trips";
import TripAvatar from "./components/TripAvatar.vue";
import TripCard from "./components/TripCard.vue";
import TripCategories from "./components/TripCategories.vue";
import TripPhotoField from "./components/TripPhotoField.vue";
import TripPhotoViewer from "./components/TripPhotoViewer.vue";
import { useTripsStore } from "./stores/trips";
import { tripDatesLabel, tripTotalLabel } from "./utils/tripLabels";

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
const openPhoto = computed(() => (openTrip.value ? tripsStore.photos[openTrip.value.id] : undefined));
const photoOpen = ref(false);
watch(() => openTrip.value?.id, () => (photoOpen.value = false));
/** An open trip's charges: day by day, or by category. */
const byDay = ref(false);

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

const PHOTOS_WAIT_MS = 1500;

// ── Charges: every statement, plus the open cycle's second-card charges ──
async function load(options: { background?: boolean } = {}) {
  const demo = auth.isDemo;
  const token = auth.token || undefined;
  if (!options.background) error.value = "";
  // No error of its own: without photos the trips show their icon.
  const photos = tripsStore.loadPhotos(demo, token).catch(() => undefined);
  try {
    const [bundle, report] = await Promise.all([
      homeData.load(demo, token),
      allReport.load(demo, token),
      tripsStore.load(demo, token, options.background),
      // A card with a photo is taller: a short wait keeps the list from jumping, a slow one is not worth it.
      Promise.race([photos, new Promise((done) => setTimeout(done, PHOTOS_WAIT_MS))]),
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
