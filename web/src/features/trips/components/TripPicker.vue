<template>
  <!-- Which trip a charge belongs to: one tap adds it, or takes it out where it already is. -->
  <div class="cp-list" role="group" :aria-label="t('Trips')">
    <button
      v-for="row in rows"
      :key="row.trip.id"
      type="button"
      class="cp-row trip-pick"
      :class="{ 'cp-row--on': row.on }"
      :aria-pressed="row.on"
      :disabled="!!savingId"
      @click="emit('pick', row.trip)"
    >
      <TripAvatar :photo="tripsStore.photos[row.trip.id]" />
      <span class="cp-name trip-pick-text">
        <span class="trip-pick-name">{{ row.trip.name }}</span>
        <span class="trip-pick-dates">{{ tripDatesLabel(row.trip) }}</span>
      </span>
      <span class="trip-pick-state" aria-hidden="true">
        {{ savingId === row.trip.id ? t("Saving…") : row.on ? t("Take out") : t("Add") }}
      </span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { t } from "@/shared/i18n";
import type { Transaction } from "@/shared/types";
import { inTrip, tripsByDistance, type Trip } from "@core/spending/trips";
import { useTripsStore } from "../stores/trips";
import { tripDatesLabel } from "../utils/tripLabels";
import TripAvatar from "./TripAvatar.vue";

const props = defineProps<{ transaction: Transaction; /** The trip being saved right now. */ savingId?: string }>();
const emit = defineEmits<{ pick: [trip: Trip] }>();

const tripsStore = useTripsStore();
/** The trip closest to the charge's day comes first. */
const rows = computed(() =>
  tripsByDistance(tripsStore.trips, props.transaction.date).map((trip) => ({ trip, on: inTrip(props.transaction, trip) })),
);
</script>
