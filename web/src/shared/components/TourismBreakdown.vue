<template>
  <!-- Under the Tourism row: what the travel money went on, each group with its kinds. -->
  <ul v-if="rows.length" class="pd-subs">
    <li v-for="row in rows" :key="row.group ?? ''" class="pd-sub" :class="{ 'pd-sub--rest': !row.group }">
      <span class="pd-sub-name">{{ tourismName(row.group) }}<small>{{ meta(row) }}</small></span>
      <b>{{ formatIlsWhole(row.total) }}</b>
      <span class="pd-sub-pct">{{ total > 0 ? `${Math.round((row.total / total) * 100)}%` : "" }}</span>
    </li>
  </ul>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { t, tourismKindName, tourismName } from "@/shared/i18n";
import { formatIlsWhole } from "@/shared/utils/format";
import type { TourismGroupRow } from "@core/spending/tourism";

const props = defineProps<{ rows: TourismGroupRow[] }>();

const total = computed(() => props.rows.reduce((s, r) => s + r.total, 0));

/** The kinds with their sums, or how many charges when the group names none. */
function meta(row: TourismGroupRow): string {
  if (!row.kinds.length) return t("{n} {n|charge|charges}", { n: row.count });
  return row.kinds.map((k) => `${tourismKindName(k.kind, row.group)} ${formatIlsWhole(k.total)}`).join(" · ");
}
</script>
