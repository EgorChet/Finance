<template>
  <section v-if="show" class="pk">
    <button type="button" class="pk-row" @click="open = true">
      <span class="pk-dot" :class="{ 'pk-dot--warn': flagged }" aria-hidden="true" />
      <span class="pk-text">
        <strong>{{ t("Check charges") }}</strong>
        <span>{{ summary }}</span>
      </span>
      <span class="pk-chevron" aria-hidden="true">›</span>
    </button>

    <BottomSheet :open="open" title="Check charges" @close="open = false">
      <p v-if="!flagged" class="pk-ok">{{ t("No double-counted holds found") }}</p>
      <ul v-else class="pk-list">
        <li v-for="(m, i) in checks.mismatches" :key="`m${i}`" class="pk-item">
          <strong>{{ merchantDisplayName(m.real) }}</strong>
          <span>{{ t("Hold {a} on {d1}, real charge {b} on {d2}", { a: formatIls(m.pending.charge_amount), d1: formatTransactionDate(m.pending.date), b: formatIls(m.real.charge_amount), d2: formatTransactionDate(m.real.date) }) }}</span>
          <span class="pk-warn">{{ t("Counted twice: {n}", { n: formatIls(m.counted) }) }}</span>
        </li>
        <li v-for="(p, i) in checks.stale" :key="`s${i}`" class="pk-item">
          <strong>{{ merchantDisplayName(p) }}</strong>
          <span>{{ t("Hold {a} on {d1} has no real charge yet", { a: formatIls(p.charge_amount), d1: formatTransactionDate(p.date) }) }}</span>
        </li>
      </ul>
      <p class="pk-note">{{ t("A card hold is counted until the bank drops it. If it stays next to the real charge, exclude the hold row in the list of charges.") }}</p>
    </BottomSheet>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import BottomSheet from "@/shared/components/BottomSheet.vue";
import { t } from "@/shared/i18n";
import { formatIls, formatTransactionDate } from "@/shared/utils/format";
import { merchantDisplayName } from "@/shared/utils/merchantNames";
import { checkPendingCharges } from "@core/spending/pendingChecks";
import type { Transaction } from "@/shared/types";

const props = defineProps<{ transactions: Transaction[]; today: string }>();
const open = ref(false);
const checks = computed(() => checkPendingCharges(props.transactions, props.today));
const flagged = computed(() => checks.value.mismatches.length + checks.value.stale.length);
const show = computed(() => props.transactions.length > 0);
const summary = computed(() => {
  const c = checks.value;
  if (!flagged.value) return t("No double-counted holds found");
  if (c.mismatches.length) return t("{n} holds counted twice · {sum}", { n: c.mismatches.length, sum: formatIls(c.doubleCounted) });
  return t("{n} holds without a charge", { n: c.stale.length });
});
</script>

<style scoped>
.pk-row {
  display: flex;
  align-items: center;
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
.pk-dot {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--success);
}
.pk-dot--warn {
  background: var(--warning);
}
.pk-text {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: 0.1rem;
}
.pk-text span {
  font-size: 0.82rem;
  color: var(--text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pk-chevron {
  font-size: 1.4rem;
  color: var(--text-faint);
}
.pk-list {
  display: grid;
  gap: 0.6rem;
  margin: 0;
  padding: 0;
  list-style: none;
}
.pk-item {
  display: grid;
  gap: 0.15rem;
  padding: 0.7rem 0.9rem;
  border-radius: 14px;
  background: var(--surface-alt);
  font-size: 0.85rem;
  color: var(--text-muted);
}
.pk-item strong {
  color: var(--text);
  font-size: 0.95rem;
}
.pk-warn {
  color: var(--warning);
  font-weight: 600;
}
.pk-ok,
.pk-note {
  margin: 0.4rem 0 0;
  font-size: 0.85rem;
  line-height: 1.4;
  color: var(--text-muted);
}
</style>
