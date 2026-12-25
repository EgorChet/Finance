<template>
  <section id="splits" class="manual-section excluded-section minor-section">
    <button
      type="button"
      class="minor-section__toggle"
      :aria-expanded="open"
      aria-controls="splits-body"
      @click="open = !open"
    >
      <span class="minor-section__title">{{ t("Split charges") }}</span>
      <span class="minor-section__count">{{ loading ? "…" : entries.length }}</span>
      <span class="minor-section__chevron" :class="{ 'is-open': open }" aria-hidden="true" />
    </button>

    <div v-show="open" id="splits-body" class="minor-section__body">
    <p class="manual-section-lead">{{ t("Charges you paid for others — only your share counts toward totals.") }}</p>

    <AppLoader
      v-if="loading"
      compact
      :title="t('Loading splits')"
      :subtitle="t('Fetching reimbursed charges')"
    />
    <template v-else>
      <p v-if="error" class="recurring-form-error">{{ error }}</p>
      <p v-else-if="!entries.length" class="manual-empty">
        {{ t("No split charges yet. Tap any charge in Spending and choose Split.") }}
      </p>
      <div v-else class="excluded-list">
        <article v-for="row in shown" :key="row.key" class="excluded-card">
          <div class="excluded-card-head">
            <span class="excluded-card-amount">
              {{ row.effective_amount != null ? formatIls(row.effective_amount) : "—" }}
            </span>
            <span class="excluded-card-date">{{ row.date ? formatTransactionDate(row.date) : "—" }}</span>
          </div>
          <p class="excluded-card-merchant">{{ merchantLabel(row) }}</p>
          <p v-if="merchantSubtitle(row)" class="excluded-card-merchant-sub">{{ merchantSubtitle(row) }}</p>
          <div class="excluded-card-footer">
            <p class="excluded-card-note">
              <span v-if="row.amount != null && row.reimbursement">
                {{ t("{total} − {back} back", { total: formatIls(row.amount), back: formatIls(row.reimbursement) }) }}
              </span>
              <span v-if="row.note"> · {{ tr(row.note) }}</span>
            </p>
            <button
              type="button"
              class="btn excluded-card-restore"
              :disabled="auth.readOnly || removingKey === row.key"
              @click="remove(row)"
            >
              {{ removingKey === row.key ? t("Removing…") : t("Remove split") }}
            </button>
          </div>
        </article>
        <button v-if="entries.length > SHOWN" type="button" class="more-pill" :class="{ 'more-pill--open': showAll }" @click="showAll = !showAll">
          {{ showAll ? t("Show fewer") : t("Show all {n}", { n: entries.length }) }}
        </button>
      </div>
      <p v-if="status" class="excluded-section-status">{{ status }}</p>
    </template>
    </div>
  </section>
</template>

<script setup lang="ts">
import { t, tr } from "@/shared/i18n";
import { merchantDisplayName } from "@/shared/utils/merchantNames";
import { friendlyError } from "@/shared/utils/friendlyError";
import { computed, onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import { removeAdjustment } from "@/shared/api/client";
import AppLoader from "@/shared/components/AppLoader.vue";
import { useAuthStore } from "@/shared/stores/auth";
import { useAdjustmentsDataStore } from "@/shared/stores/viewData";
import { invalidateSpendingDataCaches } from "@/shared/stores/invalidateCaches";
import type { AdjustmentItem } from "@/shared/types";
import { formatIls, formatTransactionDate } from "@/shared/utils/format";

const emit = defineEmits<{ changed: [] }>();
const auth = useAuthStore();
// Rarely used: collapsed by default, opened when linked to directly (#splits).
const open = ref(useRoute().hash === "#splits");
const adjustmentsData = useAdjustmentsDataStore();
const loading = ref(true);
const error = ref("");
const status = ref("");
const entries = ref<AdjustmentItem[]>([]);
const SHOWN = 6;
const showAll = ref(false);
const shown = computed(() => (showAll.value ? entries.value : entries.value.slice(0, SHOWN)));
const removingKey = ref<string | null>(null);

function merchantLabel(row: AdjustmentItem): string {
  if (!row.merchant_en?.trim() && !row.merchant_he?.trim()) return row.key;
  return merchantDisplayName({ merchant_he: row.merchant_he ?? "", merchant_en: row.merchant_en });
}

function merchantSubtitle(row: AdjustmentItem): string | null {
  const en = row.merchant_en?.trim();
  const he = row.merchant_he?.trim();
  if (!en || !he || en === he) return null;
  return he;
}

async function load(options: { background?: boolean; force?: boolean } = {}) {
  const demo = auth.isDemo;
  const token = auth.token || undefined;
  const cached = !options.force && !options.background && adjustmentsData.peek(demo, token);

  if (cached) {
    entries.value = cached.filter((e) => e.reimbursement > 0);
    loading.value = false;
    void load({ background: true });
    return;
  }

  if (!options.background) {
    loading.value = true;
    error.value = "";
    status.value = "";
  }
  try {
    entries.value = (await adjustmentsData.load(demo, token, options)).filter((e) => e.reimbursement > 0);
  } catch (e) {
    if (!options.background) {
      error.value = friendlyError(e);
      entries.value = [];
    }
  } finally {
    if (!options.background) loading.value = false;
  }
}

async function remove(row: AdjustmentItem) {
  if (auth.readOnly) return;
  removingKey.value = row.key;
  status.value = "";
  try {
    await removeAdjustment(row.key, auth.token || undefined);
    entries.value = entries.value.filter((e) => e.key !== row.key);
    adjustmentsData.invalidate();
    invalidateSpendingDataCaches();
    emit("changed");
    status.value = t("Split removed — totals will update on Overview.");
  } catch (e) {
    status.value = friendlyError(e);
  } finally {
    removingKey.value = null;
  }
}

onMounted(load);
</script>
