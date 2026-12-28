<template>
  <!-- A trip's photo across the whole screen. A tap anywhere closes it. -->
  <Teleport to="body">
    <div v-if="open" ref="panel" class="trip-photo-full" role="dialog" aria-modal="true" :aria-label="name" tabindex="-1" @click="emit('close')">
      <button type="button" class="bs-close trip-photo-full-close" :aria-label="t('Close')">✕</button>
      <img :src="photo" :alt="name" />
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { t } from "@/shared/i18n";
import { useDialog } from "@/shared/composables/useDialog";

const props = defineProps<{ open: boolean; photo: string; name: string }>();
const emit = defineEmits<{ close: [] }>();

const panel = ref<HTMLElement | null>(null);
useDialog(() => props.open, panel, { onEscape: () => emit("close") });
</script>
