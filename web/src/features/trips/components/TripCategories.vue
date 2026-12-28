<template>
  <!-- What the trip's money went on. A row opens its charges, or its kinds first when it has several. -->
  <div class="trip-cats">
    <p class="category-legend-hint">{{ t("Tap a category to see its charges.") }}</p>
    <div class="category-accordion-list">
      <CategoryRow
        v-for="row in rows"
        :key="row.key"
        chevron
        :name="nameOf(row)"
        :icon="row.category"
        :tourism="row.group"
        :amount="row.total"
        :pct="sharePct(row.total, total)"
        :count="row.count"
        :open="isOpen(row.key)"
        @toggle="toggle(row.key)"
      >
        <template v-if="row.kinds.length">
          <CategoryRow
            v-for="k in row.kinds"
            :key="k.kind"
            nested
            chevron
            :name="tourismKindName(k.kind, row.group)"
            :icon="row.category"
            :tourism="k.kind"
            :amount="k.total"
            :pct="sharePct(k.total, row.total)"
            :count="k.count"
            :open="isOpen(`${row.key}::${k.kind}`)"
            @toggle="toggle(`${row.key}::${k.kind}`)"
          >
            <TransactionList v-bind="listProps" :transactions="k.transactions" @adjust="(tx) => emit('adjust', tx)" />
          </CategoryRow>
        </template>
        <TransactionList v-else v-bind="listProps" :transactions="row.transactions" @adjust="(tx) => emit('adjust', tx)" />
      </CategoryRow>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { catName, t, tourismKindName, tourismName } from "@/shared/i18n";
import TransactionList from "@/shared/components/TransactionList.vue";
import CategoryRow from "@/features/spending/components/CategoryRow.vue";
import type { Transaction } from "@/shared/types";
import { TOURISM } from "@core/spending/tourism";
import { tripBreakdown, type TripGroupRow } from "@core/spending/trips";

const props = defineProps<{
  /** The trip's charges. */
  transactions: Transaction[];
  total: number;
  adjustable: boolean;
  adjustingKey: string | null;
}>();
const emit = defineEmits<{ adjust: [tx: Transaction] }>();

const rows = computed(() => tripBreakdown(props.transactions));

const listProps = computed(() => ({
  title: "",
  showSort: false,
  defaultLimit: 10,
  adjustable: props.adjustable,
  adjustingKey: props.adjustingKey,
}));

/** Tourism charges without a subcategory, next to those that have one, are the ones still to sort. */
function nameOf(row: TripGroupRow<Transaction>): string {
  if (row.group) return tourismName(row.group);
  return row.category === TOURISM && rows.value.some((r) => r.group) ? tourismName(null) : catName(row.category);
}

function sharePct(amount: number, whole: number): number {
  return whole ? Math.round((amount / whole) * 100) : 0;
}

// The only row is open from the start: there is nothing to choose between.
const openKeys = ref(new Set<string>(rows.value.length === 1 ? [rows.value[0]!.key] : []));
const isOpen = (key: string) => openKeys.value.has(key);

function toggle(key: string) {
  if (!openKeys.value.delete(key)) openKeys.value.add(key);
}
</script>
