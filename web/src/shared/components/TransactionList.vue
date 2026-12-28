<template>
  <div>
    <div v-if="title || showSort" class="tx-list-header">
      <strong v-if="title">{{ t(title) }}</strong>
      <div v-if="showSort" class="tx-list-sort">
        <button
          v-for="col in sortOptions"
          :key="col.key"
          type="button"
          class="tx-sort-btn"
          :class="{ active: sortKey === col.key }"
          @click="setSort(col.key)"
        >
          {{ t(col.label) }}{{ sortKey === col.key ? (sortDir === 'desc' ? ' ↓' : ' ↑') : '' }}
        </button>
      </div>
    </div>

    <div class="tx-row-mobile">
      <section v-for="group in groups" :key="group.key" class="tx-group">
        <header v-if="group.label" class="tx-group-head">
          <span>{{ group.label }}</span>
          <span class="tx-group-total">
            <small v-if="group.hidden" class="tx-group-more">{{ t("+{n} more", { n: group.hidden }) }} · </small>{{ formatIlsWhole(group.total) }}
          </span>
        </header>
        <component
          :is="hasActions ? 'button' : 'div'"
          v-for="row in group.rows"
          :key="row.key"
          :type="hasActions ? 'button' : undefined"
          class="tx-row"
          :class="{ 'tx-row--tappable': hasActions, 'tx-row--busy': actingKey === row.key, 'tx-row--second-card': row.secondCard, 'tx-row--cash': row.cash }"
          :aria-label="hasActions ? `${row.merchant}, ${formatChargeAmount(row.tx)}: ${t('actions')}` : undefined"
          @click="hasActions && openSheet(row)"
        >
          <MerchantIcon :merchant-he="row.tx.merchant_he" :merchant-en="row.tx.merchant_en" :category="row.category" :category-only="row.secondCard" :tourism="row.tourism" />
          <span class="tx-row-body">
            <span class="tx-row-merchant">{{ row.merchant }}</span>
            <span class="tx-row-amount" :class="{ 'tx-row-amount--refund': row.tx.charge_amount < 0 }">
              {{ actingKey === row.key ? "…" : row.amountParts.primary }}
            </span>
            <span class="tx-row-meta">
              <span v-if="row.metaLabel" class="tx-row-meta-text">{{ row.metaLabel }}</span>
              <span v-if="row.cardLabel" class="tx-row-card">{{ row.cardLabel }}</span>
              <span v-if="row.reimbursementLabel" class="tx-row-reimbursement">{{ row.reimbursementLabel }}</span>
            </span>
            <span
              v-if="actingKey !== row.key && row.amountParts.secondary"
              class="tx-amount-secondary"
              :class="{ 'tx-row-amount--refund': row.tx.charge_amount < 0 }"
            >{{ row.amountParts.secondary }}</span>
            <span v-if="row.note" class="tx-row-note">{{ row.note }}</span>
          </span>
        </component>
      </section>
    </div>

    <!-- Rarely used actions live in a sheet that opens on tap, not on every row. -->
    <Teleport to="body">
      <Transition name="tx-sheet">
        <div v-if="sheetRow" class="tx-sheet-backdrop tx-actions-backdrop" @click.self="closeSheet">
          <div ref="actionsPanel" class="tx-sheet tx-actions-sheet" tabindex="-1" role="dialog" aria-modal="true" :aria-label="sheetRow.merchant">
            <div class="tx-sheet-grabber" aria-hidden="true" />
            <div class="tx-sheet-head">
              <div class="tx-sheet-merchant">{{ sheetRow.merchant }}</div>
              <div
                class="tx-sheet-amount"
                :class="{
                  'tx-row-amount--refund': sheetRow.tx.charge_amount < 0,
                  'tx-row-amount--stack': !!sheetRow.amountParts.secondary,
                }"
              >
                <span class="tx-amount-primary">{{ sheetRow.amountParts.primary }}</span>
                <span v-if="sheetRow.amountParts.secondary" class="tx-amount-secondary">{{ sheetRow.amountParts.secondary }}</span>
              </div>
              <div class="tx-sheet-meta">
                {{ sheetRow.dateLabel }}<span v-if="sheetRow.category"> · {{ catName(sheetRow.category) }}</span><span v-if="sheetRow.tourism"> · {{ tourismName(sheetRow.tourism) }}</span><span v-if="sheetRow.cardLabel"> · {{ sheetRow.cardLabel }}</span>
              </div>
              <div v-if="sheetRow.reimbursementLabel" class="tx-sheet-note">{{ sheetRow.reimbursementLabel }}</div>
              <div v-if="sheetRow.note" class="tx-sheet-usernote">{{ sheetRow.note }}</div>
            </div>
            <div class="tx-sheet-actions">
              <button v-if="adjustable" type="button" class="tx-sheet-action" @click="openNote">
                <span class="tx-sheet-action-title">{{ sheetRow.note ? t("Edit note") : t("Add a note") }}</span>
                <span class="tx-sheet-action-hint">{{ t("In your own words, e.g. a cozy cafe near the Colosseum") }}</span>
              </button>
              <button v-if="adjustable" type="button" class="tx-sheet-action" @click="openCategory">
                <span class="tx-sheet-action-title">{{ sheetRow.tx.category_override ? t("Category: {name}", { name: catName(sheetRow.category) }) : t("Change category") }}</span>
                <span class="tx-sheet-action-hint">
                  {{ isBitTransfer(sheetRow.tx) ? t("What was this BIT transfer for? Only this charge changes") : t("Only this charge — other charges from this store stay as they are") }}
                </span>
              </button>
              <button v-if="adjustable && trips.length" type="button" class="tx-sheet-action" @click="openTrips">
                <span class="tx-sheet-action-title">{{ sheetTrip.title }}</span>
                <span class="tx-sheet-action-hint">{{ sheetTrip.hint }}</span>
              </button>
              <button v-if="adjustable" type="button" class="tx-sheet-action" @click="runSheet('adjust')">
                <span class="tx-sheet-action-title">{{ t(sheetRow.adjustLabel) }}</span>
                <span class="tx-sheet-action-hint">{{ t("Someone paid you back for part of it") }}</span>
              </button>
              <button v-if="adjustable && isHold(sheetRow.tx)" type="button" class="tx-sheet-action" @click="openHold">
                <span class="tx-sheet-action-title">{{ t("It's a hold — less will be charged") }}</span>
                <span class="tx-sheet-action-hint">{{ t("EV Edge, Pango and the like block an amount but charge less or nothing") }}</span>
              </button>
              <button v-if="canMakeRegular(sheetRow.tx)" type="button" class="tx-sheet-action" @click="openRegular">
                <span class="tx-sheet-action-title">{{ t("Make regular") }}</span>
                <span class="tx-sheet-action-hint">{{ t("Set aside every cycle until it comes, like nails or a haircut") }}</span>
              </button>
              <button v-if="excludeable" type="button" class="tx-sheet-action" @click="runSheet('exclude')">
                <span class="tx-sheet-action-title">{{ t("Exclude from spending") }}</span>
                <span class="tx-sheet-action-hint">{{ t("Not a real expense, e.g. a transfer or a refund pair") }}</span>
              </button>
            </div>
            <button type="button" class="btn tx-sheet-cancel" @click="closeSheet">{{ t("Cancel") }}</button>
          </div>
        </div>
      </Transition>
    </Teleport>

    <BottomSheet :open="!!categoryRow" :title="categoryRow ? categoryRow.merchant : ''" @close="categoryRow = null">
      <template v-if="categoryRow">
        <p class="tx-cat-meta">
          {{ formatChargeAmount(categoryRow.tx) }} · {{ formatTransactionDate(categoryRow.tx.date) }}
          <template v-if="isBitTransfer(categoryRow.tx)"> · {{ t("e.g. paying someone back for dinner → Eating out") }}</template>
        </p>
        <CategoryPicker v-model="draftCategory" :options="CATEGORY_PICKLIST" :suggestions="categorySuggestions" />
        <p v-if="categoryError" class="tx-cat-error" role="alert">{{ categoryError }}</p>
      </template>
      <template v-if="categoryRow" #footer>
        <button v-if="categoryRow.tx.category_override" type="button" class="btn" :disabled="savingCategory" @click="pickCategory(null)">
          {{ t("Back to {name}", { name: categoryRow.tx.category_original ? catName(categoryRow.tx.category_original) : t("the store's category") }) }}
        </button>
        <button
          type="button"
          class="btn btn-primary"
          :disabled="savingCategory || !draftCategory || draftCategory === categoryRow.category"
          @click="pickCategory(draftCategory)"
        >
          {{ savingCategory ? t("Saving…") : t("Save") }}
        </button>
      </template>
    </BottomSheet>

    <BottomSheet :open="!!noteRow" :title="noteRow ? noteRow.merchant : ''" @close="noteRow = null">
      <template v-if="noteRow">
        <p class="tx-cat-meta">{{ formatChargeAmount(noteRow.tx) }} · {{ formatTransactionDate(noteRow.tx.date) }}</p>
        <label class="sheet-field">
          <span class="sheet-field__label">{{ t("Note") }}</span>
          <textarea
            v-model="noteDraft"
            class="tx-note-input"
            rows="3"
            :maxlength="CHARGE_NOTE_MAX_LENGTH"
            enterkeyhint="done"
            autocomplete="off"
            :placeholder="t('e.g. a cozy cafe near the Colosseum')"
            @keydown.enter.exact.prevent="saveNote"
          />
          <span class="sheet-field__hint">{{ t("It stays with this charge, also when the statement is uploaded again.") }}</span>
        </label>
        <p v-if="noteError" class="tx-cat-error" role="alert">{{ noteError }}</p>
      </template>
      <template v-if="noteRow" #footer>
        <button v-if="noteRow.note" type="button" class="btn" :disabled="noteSaving" @click="removeNote">
          {{ t("Remove note") }}
        </button>
        <button
          type="button"
          class="btn btn-primary"
          :disabled="noteSaving || !noteDraft.trim() || noteDraft.trim() === noteRow.note"
          @click="saveNote"
        >
          {{ noteSaving ? t("Saving…") : t("Save") }}
        </button>
      </template>
    </BottomSheet>

    <BottomSheet :open="!!tripRow" title="Which trip?" @close="tripRow = null">
      <template v-if="tripRow">
        <p class="tx-cat-meta">{{ tripRow.merchant }} · {{ formatChargeAmount(tripRow.tx) }} · {{ formatTransactionDate(tripRow.tx.date) }}</p>
        <TripPicker :transaction="tripRow.tx" :saving-id="tripSaving" @pick="pickTrip" />
        <p v-if="tripError" class="tx-cat-error" role="alert">{{ tripError }}</p>
      </template>
    </BottomSheet>

    <BottomSheet :open="!!holdRow" :title="holdRow ? holdRow.merchant : ''" @close="holdRow = null">
      <template v-if="holdRow">
        <p class="tx-cat-meta">
          {{ t("Blocked now: {amount}. How much will really be charged?", { amount: formatIls(holdRow.tx.charge_amount) }) }}
        </p>
        <div class="find-presets">
          <button type="button" class="find-chip" :class="{ 'find-chip--on': holdAmount === 0 }" @click="holdAmount = 0">{{ t("Nothing (₪0)") }}</button>
        </div>
        <SheetAmountInput v-model="holdAmount" :label="t('Will be charged')" placeholder="0" />
        <p v-if="holdError" class="tx-cat-error" role="alert">{{ holdError }}</p>
      </template>
      <template v-if="holdRow" #footer>
        <button type="button" class="btn btn-primary" :disabled="holdSaving || holdAmount >= holdRow.tx.charge_amount" @click="saveHold">
          {{ holdSaving ? t("Saving…") : t("Save") }}
        </button>
      </template>
    </BottomSheet>

    <BottomSheet :open="!!regularRow" :title="regularRow ? regularRow.merchant : ''" @close="regularRow = null">
      <template v-if="regularRow">
        <p class="tx-cat-meta">
          {{ regularExisting ? t("Already on your regular bills. Saving changes the amount.") : t("Set aside every cycle until it comes. If it comes, it is charged as usual; if you skip a month, release it under Budget → Bills on your card.") }}
        </p>
        <SheetAmountInput v-model="regularAmount" :label="t('Set aside each cycle')" placeholder="0" />
        <p v-if="regularError" class="tx-cat-error" role="alert">{{ regularError }}</p>
      </template>
      <template v-if="regularRow" #footer>
        <button type="button" class="btn btn-primary" :disabled="regularSaving || !regularLoaded || !(regularAmount > 0)" @click="saveRegular">
          {{ regularSaving ? t("Saving…") : t("Save") }}
        </button>
      </template>
    </BottomSheet>

    <nav
      v-if="paginated && totalPages > 1"
      class="tx-pagination"
      :aria-label="t('Charge pages')"
    >
      <button
        type="button"
        class="btn btn-ghost tx-pagination-btn"
        :disabled="currentPage <= 1"
        @click="currentPage -= 1"
      >
        {{ t("Previous") }}
      </button>
      <span class="tx-pagination-meta">
        {{ paginationRangeLabel }} · {{ t("page {n} of {total}", { n: currentPage, total: totalPages }) }}
      </span>
      <button
        type="button"
        class="btn btn-ghost tx-pagination-btn"
        :disabled="currentPage >= totalPages"
        @click="currentPage += 1"
      >
        {{ t("Next") }}
      </button>
    </nav>
    <p
      v-else-if="paginated && total > 0"
      class="tx-pagination-meta tx-pagination-meta--solo"
    >
      {{ t("{n} {n|charge|charges}", { n: total }) }}
    </p>
    <button
      v-else-if="total > defaultLimit && !showAll"
      type="button"
      class="more-pill"
      @click="showAll = true"
    >
      {{ t("Show all {n} charges", { n: total }) }}
    </button>
    <button
      v-else-if="total > defaultLimit && showAll"
      type="button"
      class="more-pill more-pill--open"
      @click="showAll = false"
    >
      {{ t("Show recent {n}", { n: defaultLimit }) }}
    </button>
    <p v-else-if="total > 0 && total <= defaultLimit" class="tx-list-count">
      {{ t("{n} {n|charge|charges}", { n: total }) }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { cardName, catName, dateTag, t, t as i18n, tourismName } from "@/shared/i18n";
import { computed, onMounted, ref, watch } from "vue";
import type { Transaction } from "@/shared/types";
import { chargeAmountParts, formatChargeAmount, formatIls, formatIlsWhole, formatTransactionDate } from "@/shared/utils/format";
import BottomSheet from "@/shared/components/BottomSheet.vue";
import MerchantIcon from "@/shared/components/MerchantIcon.vue";
import { merchantDisplayName } from "@/shared/utils/merchantNames";
import CategoryPicker from "@/shared/components/CategoryPicker.vue";
import { useDialog } from "@/shared/composables/useDialog";
import { showToast } from "@/shared/composables/useToast";
import { chargeSuggestions } from "@/shared/utils/categorySuggest";
import { CATEGORY_PICKLIST } from "@/shared/categories";
import { friendlyError } from "@/shared/utils/friendlyError";
import { isBitTransfer, saveChargeCategory } from "@/shared/composables/useChargeCategory";
import { effectiveSpend } from "@/shared/utils/transaction";
import { transactionRowKey } from "@/shared/utils/transaction";
import SheetAmountInput from "@/shared/components/SheetAmountInput.vue";
import { addExclusion, fetchRegularCharges, removeAdjustment, removeExclusion, saveRegularCharges, upsertAdjustment } from "@/shared/api/client";
import { customRuleKey, type RegularChargeOverrides } from "@core/spending/regularCharges";
import { useAuthStore } from "@/shared/stores/auth";
import TripPicker from "@/features/trips/components/TripPicker.vue";
import { useTripsStore } from "@/features/trips/stores/trips";
import { tripDatesLabel } from "@/features/trips/utils/tripLabels";
import { extraChargeCard, isCashCharge } from "@core/spending/extraCharges";
import { txTourismSubcategory } from "@core/spending/tourism";
import { inTrip, setTripMembership, tripsWithTransaction, type Trip } from "@core/spending/trips";
import { useAdjustmentsDataStore, useExclusionsDataStore } from "@/shared/stores/viewData";
import { invalidateAllDataCaches, invalidateSpendingDataCaches } from "@/shared/stores/invalidateCaches";
import { emitSpendingRefresh } from "@/features/spending/composables/useSpendingRefresh";
import { transactionKey } from "@/shared/utils/transactionKey";
import { HOLD_NOTE, isHold } from "@/shared/utils/holds";
import { useChargeNotesStore } from "@/shared/stores/chargeNotes";
import { CHARGE_NOTE_MAX_LENGTH, cleanChargeNoteText } from "@core/spending/chargeNotes";

type SortKey = "date" | "merchant" | "category" | "amount";

const props = withDefaults(
  defineProps<{
    transactions: Transaction[];
    title?: string;
    showCategory?: boolean;
    categoryFilter?: string;
    defaultLimit?: number;
    paginated?: boolean;
    statementBilling?: string | null;
    /** Live cycle's first day: charges dated before it are marked "bought before the cycle". */
    cycleStart?: string | null;
    showSort?: boolean;
    excludeable?: boolean;
    adjustable?: boolean;
    excludingKey?: string | null;
    adjustingKey?: string | null;
  }>(),
  {
    title: "Transactions",
    showCategory: false,
    defaultLimit: 25,
    paginated: false,
    statementBilling: null,
    cycleStart: null,
    showSort: true,
    excludeable: false,
    adjustable: false,
    excludingKey: null,
    adjustingKey: null,
  },
);

const emit = defineEmits<{
  exclude: [tx: Transaction];
  adjust: [tx: Transaction];
}>();

const actingKey = computed(() => props.adjustingKey || props.excludingKey);

// Your own words on a charge ("a cozy cafe near the Colosseum"), shown under it in every list.
const chargeNotes = useChargeNotesStore();
onMounted(() => void chargeNotes.ensure());

const showAll = ref(false);
const currentPage = ref(1);
const sortKey = ref<SortKey>("date");
const sortDir = ref<"asc" | "desc">("desc");

const sortOptions: { key: SortKey; label: string }[] = [
  { key: "date", label: "Date" },
  { key: "amount", label: "Amount" },
  { key: "merchant", label: "Merchant" },
];

watch(
  () => props.transactions,
  () => {
    showAll.value = false;
    currentPage.value = 1;
  },
);

const filtered = computed(() => {
  let txs = [...props.transactions];
  if (props.categoryFilter) {
    txs = txs.filter((t) => t.category_en === props.categoryFilter);
  }
  return txs;
});

const sorted = computed(() => {
  const txs = filtered.value.slice();
  const dir = sortDir.value === "asc" ? 1 : -1;
  txs.sort((a, b) => {
    if (sortKey.value === "date") return dir * a.date.localeCompare(b.date);
    if (sortKey.value === "amount") {
      const aAmt = a.effective_amount ?? a.charge_amount;
      const bAmt = b.effective_amount ?? b.charge_amount;
      return dir * (aAmt - bAmt);
    }
    if (sortKey.value === "category") {
      return dir * (a.category_en || "").localeCompare(b.category_en || "");
    }
    const ma = merchantDisplayName(a);
    const mb = merchantDisplayName(b);
    return dir * ma.localeCompare(mb);
  });
  return txs;
});

const total = computed(() => sorted.value.length);
const totalPages = computed(() => Math.max(1, Math.ceil(total.value / props.defaultLimit)));

const paginationRangeLabel = computed(() => {
  if (!total.value) return "";
  const start = (currentPage.value - 1) * props.defaultLimit + 1;
  const end = Math.min(currentPage.value * props.defaultLimit, total.value);
  return t("{start}–{end} of {total} charges", { start: start.toLocaleString(), end: end.toLocaleString(), total: total.value.toLocaleString() });
});

const visibleRows = computed(() => {
  let txs = sorted.value;
  if (props.paginated) {
    const start = (currentPage.value - 1) * props.defaultLimit;
    txs = txs.slice(start, start + props.defaultLimit);
  } else if (!showAll.value) {
    txs = txs.slice(0, props.defaultLimit);
  }
  return txs.map((t) => ({
    key: transactionRowKey(t),
    tx: t,
    dateLabel: formatChargeDate(t),
    merchant: merchantDisplayName(t),
    category: t.category_en || "Uncategorized",
    tourism: txTourismSubcategory(t),
    // Paid with the second card or in cash, whatever the category: a tinted row with the category's icon.
    secondCard: extraChargeCard(t) !== null,
    cash: isCashCharge(t),
    cardLabel: extraChargeCard(t) === null ? "" : cardName(extraChargeCard(t)!),
    metaLabel: rowMeta(t),
    amount: t.effective_amount ?? t.charge_amount,
    amountParts: chargeAmountParts(t),
    adjustLabel: t.reimbursement ? "Edit split" : "Split",
    note: chargeNotes.noteFor(t),
    reimbursementLabel: t.reimbursement
      ? t.reimbursement_note?.startsWith(HOLD_NOTE)
        ? i18n("hold {total} · counted as {amount}", { total: formatIls(t.charge_amount), amount: formatIls(t.charge_amount - t.reimbursement) })
        : i18n("{total} − {back} back", { total: formatIls(t.charge_amount), back: formatIls(t.reimbursement) })
      : null,
  }));
});

/** Grouped by day when sorted by date; one flat group otherwise. */
const groups = computed(() => {
  const rows = visibleRows.value;
  if (sortKey.value !== "date") return [{ key: "all", label: "", total: 0, hidden: 0, rows }];
  // The day's total counts every charge of that day, also the ones below "Show all".
  const dayTotals = new Map<string, number>();
  const dayCounts = new Map<string, number>();
  for (const tx of sorted.value) {
    const day = tx.date.slice(0, 10);
    dayTotals.set(day, (dayTotals.get(day) ?? 0) + effectiveSpend(tx));
    dayCounts.set(day, (dayCounts.get(day) ?? 0) + 1);
  }
  const out: { key: string; label: string; total: number; hidden: number; rows: typeof rows }[] = [];
  for (const row of rows) {
    const day = row.tx.date.slice(0, 10);
    let g = out[out.length - 1];
    if (!g || g.key !== day) {
      g = { key: day, label: dayLabel(day), total: dayTotals.get(day) ?? 0, hidden: 0, rows: [] };
      out.push(g);
    }
    g.rows.push(row);
  }
  for (const g of out) g.hidden = Math.max(0, (dayCounts.get(g.key) ?? 0) - g.rows.length);
  return out;
});

function dayLabel(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const now = new Date();
  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString(dateTag(), {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

/** Under the merchant: category (when shown); billing footnotes only for a real cycle-boundary quirk. */
function rowMeta(t: Transaction): string {
  const parts: string[] = [];
  if (sortKey.value !== "date") parts.push(formatTransactionDate(t.date));
  if (props.showCategory) parts.push(catName(t.category_en || "Uncategorized"));
  const tourism = txTourismSubcategory(t);
  if (tourism) parts.push(tourismName(tourism));
  // Entered by hand under Budget (Cibus, car loan, one-off charges): not from the card statement.
  if (t.notes?.startsWith("fixed_charge:")) {
    parts.push(i18n("added by you · not on the card"));
    return parts.join(" · ");
  }
  // Only interesting billing note: bought before this 10–10 cycle started (e.g. 8th) but
  // charged on its statement (~12th). Calendar month ≠ cycle label is normal — skip it.
  if (props.cycleStart && t.date.slice(0, 10) < props.cycleStart) {
    parts.push(i18n("bought before the cycle, charged in it"));
  }
  if (props.adjustable && !t.category_override && isBitTransfer(t)) parts.push(i18n("tap to say what it was for"));
  return parts.join(" · ");
}

function emitExclude(tx: Transaction) {
  emit("exclude", tx);
}

function emitAdjust(tx: Transaction) {
  emit("adjust", tx);
}

type TxRow = (typeof visibleRows.value)[number];

const hasActions = computed(() => props.excludeable || props.adjustable);
const sheetRow = ref<TxRow | null>(null);

function openSheet(row: TxRow) {
  if (actingKey.value === row.key) return;
  sheetRow.value = row;
  if (props.adjustable) {
    const auth = useAuthStore();
    void tripsStore.load(auth.isDemo, auth.token || undefined).catch(() => undefined);
  }
}

// ── Trips: put a charge in a trip (a flight paid weeks before) or take it out ──
const tripsStore = useTripsStore();
const trips = computed(() => tripsStore.trips);
const tripRow = ref<TxRow | null>(null);
/** Id of the trip being saved, "" when none is. */
const tripSaving = ref("");
const tripError = ref("");

/** With one trip the action does it at once; with more it opens the list of them. */
const sheetTrip = computed(() => {
  const row = sheetRow.value;
  if (!row) return { title: "", hint: "" };
  const holding = tripsWithTransaction(row.tx, trips.value);
  const only = trips.value.length === 1 ? trips.value[0]! : null;
  if (only) {
    return { title: holding.length ? t("Take out of trip {name}", { name: only.name }) : t("Add to trip {name}", { name: only.name }), hint: tripDatesLabel(only) };
  }
  return {
    title: holding.length ? t("Trip: {name}", { name: holding.map((trip) => trip.name).join(", ") }) : t("Add to a trip"),
    hint: t("Count it in a trip, e.g. a flight paid before you left"),
  };
});

function openTrips() {
  const row = sheetRow.value;
  if (!row) return;
  tripError.value = "";
  closeSheet();
  if (trips.value.length > 1) {
    const auth = useAuthStore();
    void tripsStore.loadPhotos(auth.isDemo, auth.token || undefined).catch(() => undefined);
    tripRow.value = row;
    return;
  }
  const only = trips.value[0];
  if (only) void toggleTrip(only, row.tx).catch((e) => showToast(friendlyError(e)));
}

async function pickTrip(trip: Trip) {
  const row = tripRow.value;
  if (!row) return;
  tripError.value = "";
  try {
    await toggleTrip(trip, row.tx);
    tripRow.value = null;
  } catch (e) {
    tripError.value = friendlyError(e);
  }
}

/** Puts the charge in the trip, or takes it out if it is there, and says so with a way back. */
async function toggleTrip(trip: Trip, tx: Transaction, undoable = true) {
  if (tripSaving.value) return;
  tripSaving.value = trip.id;
  const member = !inTrip(tx, trip);
  try {
    await tripsStore.save(setTripMembership(trip, tx, member), useAuthStore().token || undefined);
  } finally {
    tripSaving.value = "";
  }
  const undo = () => {
    const saved = trips.value.find((item) => item.id === trip.id);
    if (saved && inTrip(tx, saved) === member) void toggleTrip(saved, tx, false).catch((e) => showToast(friendlyError(e)));
  };
  showToast(member ? t("Added to trip {name}", { name: trip.name }) : t("Taken out of trip {name}", { name: trip.name }), undoable ? { label: t("Undo"), run: undo } : undefined);
}

function closeSheet() {
  sheetRow.value = null;
}

const actionsPanel = ref<HTMLElement | null>(null);
useDialog(() => !!sheetRow.value, actionsPanel, { onEscape: closeSheet });

const categoryRow = ref<TxRow | null>(null);
const categorySuggestions = computed(() =>
  categoryRow.value ? chargeSuggestions(categoryRow.value.tx, props.transactions) : [],
);
const savingCategory = ref(false);
const categoryError = ref("");

const draftCategory = ref("");

// ── Holds: a pending charge that will really be smaller (EV charging, parking) or nothing ──
const holdRow = ref<TxRow | null>(null);
const holdAmount = ref(0);
const holdSaving = ref(false);
const holdError = ref("");


function openHold() {
  holdRow.value = sheetRow.value;
  holdAmount.value = 0;
  holdError.value = "";
  closeSheet();
}

async function saveHold() {
  const row = holdRow.value;
  if (!row || holdSaving.value) return;
  const tx = row.tx;
  const real = Math.max(0, Math.round(holdAmount.value * 100) / 100);
  const token = useAuthStore().token || undefined;
  holdSaving.value = true;
  holdError.value = "";
  try {
    if (real <= 0) {
      await addExclusion({ transaction: tx, note: `${HOLD_NOTE} — won't be charged` }, token);
    } else {
      await upsertAdjustment({ transaction: tx, reimbursement: Math.round((tx.charge_amount - real) * 100) / 100, note: `${HOLD_NOTE} — expected ₪${real}` }, token);
    }
    holdRow.value = null;
    useAdjustmentsDataStore().invalidate();
    useExclusionsDataStore().invalidate();
    invalidateSpendingDataCaches();
    emitSpendingRefresh();
    const key = transactionKey(tx);
    showToast(
      real <= 0 ? t("Not counted: {name} {amount}", { name: row.merchant, amount: formatIls(tx.charge_amount) }) : t("Counted as {amount}", { amount: formatIls(real) }),
      {
        label: t("Undo"),
        run: () => {
          const undo = real <= 0 ? removeExclusion(key, token) : removeAdjustment(key, token);
          void undo.then(() => {
            useAdjustmentsDataStore().invalidate();
            useExclusionsDataStore().invalidate();
            invalidateSpendingDataCaches();
            emitSpendingRefresh();
          });
        },
      },
    );
  } catch (e) {
    holdError.value = friendlyError(e);
  } finally {
    holdSaving.value = false;
  }
}

// ── Make regular: set the charge aside every cycle until it comes (like nails, a haircut) ──
const regularRow = ref<TxRow | null>(null);
const regularAmount = ref(0);
const regularSaving = ref(false);
const regularError = ref("");
/** The bills already saved: a save replaces the whole list, so it must be read first and kept. */
const regularOverrides = ref<RegularChargeOverrides>({});
const regularLoaded = ref(false);
const regularExisting = computed(() => !!regularRow.value && !!regularOverrides.value[customRuleKey(regularRow.value.tx.merchant_he)]?.custom);

function canMakeRegular(tx: Transaction): boolean {
  const auth = useAuthStore();
  return props.adjustable && !auth.isDemo && auth.canEditBudget && tx.charge_amount > 0 && !!tx.merchant_he?.trim() && !isHold(tx);
}

async function openRegular() {
  const row = sheetRow.value;
  if (!row) return;
  regularRow.value = row;
  regularAmount.value = Math.round(row.tx.charge_amount);
  regularError.value = "";
  regularLoaded.value = false;
  regularOverrides.value = {};
  closeSheet();
  try {
    const res = await fetchRegularCharges(useAuthStore().token || undefined);
    if (regularRow.value !== row) return;
    regularOverrides.value = res.overrides ?? {};
    regularLoaded.value = true;
    const existing = regularOverrides.value[customRuleKey(row.tx.merchant_he)];
    if (existing?.amount) regularAmount.value = existing.amount;
  } catch (e) {
    regularError.value = friendlyError(e);
  }
}

async function saveRegular() {
  const row = regularRow.value;
  if (!row || regularSaving.value || !regularLoaded.value) return;
  const key = customRuleKey(row.tx.merchant_he);
  const before = regularOverrides.value;
  const amount = Math.round(regularAmount.value * 100) / 100;
  if (!(amount > 0)) return;
  // Keeps a name, hand-set alias or skip the bill already has; turning it on again clears "off".
  const { off: _off, ...kept } = before[key] ?? {};
  const next: RegularChargeOverrides = {
    ...before,
    [key]: { ...kept, custom: { name: row.merchant, merchant: row.tx.merchant_he.trim(), irregular: true }, amount },
  };
  const token = useAuthStore().token || undefined;
  regularSaving.value = true;
  regularError.value = "";
  try {
    await saveRegularCharges(next, token);
    regularRow.value = null;
    invalidateAllDataCaches();
    emitSpendingRefresh();
    showToast(t("{name} is now a regular bill: {amount} set aside each cycle", { name: row.merchant, amount: formatIls(amount) }), {
      label: t("Undo"),
      run: () => {
        void saveRegularCharges(before, token).then(() => {
          invalidateAllDataCaches();
          emitSpendingRefresh();
        });
      },
    });
  } catch (e) {
    regularError.value = friendlyError(e);
  } finally {
    regularSaving.value = false;
  }
}

// ── Note: your own words on one charge ──
const noteRow = ref<TxRow | null>(null);
const noteDraft = ref("");
const noteSaving = ref(false);
const noteError = ref("");

function openNote() {
  noteRow.value = sheetRow.value;
  noteDraft.value = sheetRow.value?.note ?? "";
  noteError.value = "";
  closeSheet();
}

async function writeNote(text: string) {
  const row = noteRow.value;
  if (!row || noteSaving.value) return;
  const previous = row.note;
  const clean = cleanChargeNoteText(text);
  if (clean === previous) {
    noteRow.value = null;
    return;
  }
  noteSaving.value = true;
  noteError.value = "";
  try {
    await chargeNotes.save(row.tx, clean);
    noteRow.value = null;
    showToast(clean ? t("Note saved") : t("Note removed"), {
      label: t("Undo"),
      run: () => void chargeNotes.save(row.tx, previous).catch(() => undefined),
    });
  } catch (e) {
    noteError.value = friendlyError(e);
  } finally {
    noteSaving.value = false;
  }
}

function saveNote() {
  if (!noteDraft.value.trim()) return;
  void writeNote(noteDraft.value);
}

function removeNote() {
  void writeNote("");
}

function openCategory() {
  categoryRow.value = sheetRow.value;
  draftCategory.value = sheetRow.value?.category ?? "";
  categoryError.value = "";
  closeSheet();
}

async function pickCategory(category: string | null) {
  const row = categoryRow.value;
  if (!row || savingCategory.value) return;
  const original = row.tx.category_original ?? row.tx.category_en;
  // Picking the store's own category is the same as clearing the override.
  const value = category && category !== original ? category : null;
  savingCategory.value = true;
  categoryError.value = "";
  const previous = row.tx.category_override ?? null;
  try {
    await saveChargeCategory(row.tx, value);
    categoryRow.value = null;
    showToast(t("Changed to {name}", { name: catName(value ?? original) }), {
      label: t("Undo"),
      run: () => void saveChargeCategory(row.tx, previous).catch(() => undefined),
    });
  } catch (e) {
    categoryError.value = friendlyError(e);
  } finally {
    savingCategory.value = false;
  }
}

function runSheet(action: "adjust" | "exclude") {
  const row = sheetRow.value;
  closeSheet();
  if (!row) return;
  if (action === "adjust") emitAdjust(row.tx);
  else emitExclude(row.tx);
}

function formatChargeDate(tx: Transaction): string {
  return formatTransactionDate(tx.date);
}

function setSort(key: SortKey) {
  if (sortKey.value === key) {
    sortDir.value = sortDir.value === "desc" ? "asc" : "desc";
  } else {
    sortKey.value = key;
    sortDir.value = key === "date" || key === "amount" ? "desc" : "asc";
  }
  currentPage.value = 1;
}
</script>
