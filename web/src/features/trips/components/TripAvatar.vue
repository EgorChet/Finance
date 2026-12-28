<template>
  <!-- The name always stands next to it, so the picture itself is not read out. -->
  <img v-if="photo" class="trip-avatar" :class="{ 'trip-avatar--lg': large }" :src="photo" alt="" />
  <CategoryIcon v-else class="trip-avatar" :class="{ 'trip-avatar--lg': large }" :category="TOURISM" />
</template>

<script setup lang="ts">
import CategoryIcon from "@/shared/components/CategoryIcon.vue";
import { TOURISM } from "@core/spending/tourism";

/** A trip's round photo, or the travel icon while it has none. */
defineProps<{ photo?: string; large?: boolean }>();
</script>
