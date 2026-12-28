<template>
  <!-- One trip in the list: its photo as a big card, with the name, the days and the sum on it. -->
  <button type="button" class="trip-card" :class="{ 'trip-card--photo': photo }">
    <img v-if="photo" class="trip-card-photo" :src="photo" alt="" />
    <CategoryIcon v-else class="trip-card-icon" :category="TOURISM" />
    <span class="trip-card-body">
      <span class="trip-card-line">
        <span class="trip-card-name">{{ trip.name }}</span>
        <b class="trip-card-total">{{ tripTotalLabel(summary) }}</b>
      </span>
      <span class="trip-card-line trip-card-meta">
        <span>{{ tripDatesLabel(trip) }}</span>
        <span>{{ t("{n} {n|charge|charges}", { n: summary.count }) }}</span>
      </span>
      <span v-if="barPct !== null" class="pd-cat-track trip-card-track"><span :style="{ width: `${barPct}%` }" /></span>
    </span>
  </button>
</template>

<script setup lang="ts">
import { t } from "@/shared/i18n";
import CategoryIcon from "@/shared/components/CategoryIcon.vue";
import { TOURISM } from "@core/spending/tourism";
import type { Trip, TripSummary } from "@core/spending/trips";
import { tripDatesLabel, tripTotalLabel } from "../utils/tripLabels";

defineProps<{
  trip: Trip;
  summary: TripSummary;
  photo?: string;
  /** This trip's sum next to the most expensive one, 0–100; null when there is nothing to compare with. */
  barPct: number | null;
}>();
</script>
