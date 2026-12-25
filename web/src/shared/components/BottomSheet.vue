<template>
  <Teleport to="body">
    <Transition name="tx-sheet">
      <div v-if="open" class="tx-sheet-backdrop" @click.self="emit('close')">
        <div ref="panel" class="tx-sheet bs" :class="{ 'bs--wide': wide }" role="dialog" aria-modal="true" :aria-label="title ? tr(title) : undefined" tabindex="-1">
          <div class="tx-sheet-grabber" aria-hidden="true" />
          <header v-if="title || $slots.head" class="bs-head">
            <slot name="head">
              <h3 class="bs-title">{{ tr(title) }}</h3>
            </slot>
            <button type="button" class="bs-close" :aria-label="t('Close')" @click="emit('close')">✕</button>
          </header>
          <div class="bs-body">
            <slot />
          </div>
          <footer v-if="$slots.footer" class="bs-footer">
            <slot name="footer" />
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { t, tr } from "@/shared/i18n";
import { ref } from "vue";
import { useDialog } from "@/shared/composables/useDialog";

const props = defineProps<{ open: boolean; title?: string; /** Two-column card on wide screens. */ wide?: boolean }>();
const emit = defineEmits<{ close: [] }>();

const panel = ref<HTMLElement | null>(null);
useDialog(() => props.open, panel, { onEscape: () => emit("close") });
</script>
