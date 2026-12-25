<template>
  <Teleport to="body">
    <div
      v-if="state.open"
      class="confirm-overlay"
      @click.self="cancel"
    >
      <div
        ref="panel"
        class="confirm-dialog"
        tabindex="-1"
        role="alertdialog"
        aria-modal="true"
        :aria-labelledby="titleId"
        :aria-describedby="messageId"
      >
        <h3
          :id="titleId"
          class="confirm-dialog-title"
          :class="{ 'confirm-dialog-title--danger': state.tone === 'danger' }"
        >
          {{ t(state.title) }}
        </h3>
        <p :id="messageId" class="confirm-dialog-message">{{ t(state.message) }}</p>
        <div class="confirm-dialog-actions">
          <button ref="cancelBtn" type="button" class="btn" @click="cancel">
            {{ t(state.cancelLabel) }}
          </button>
          <button
            type="button"
            class="btn"
            :class="state.tone === 'danger' ? 'btn-danger' : 'btn-primary'"
            @click="accept"
          >
            {{ t(state.confirmLabel) }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { t } from "@/shared/i18n";
import { ref } from "vue";
import { useConfirmState } from "@/shared/composables/useConfirm";
import { useDialog } from "@/shared/composables/useDialog";

const { state, accept, cancel } = useConfirmState();
const cancelBtn = ref<HTMLButtonElement | null>(null);
const panel = ref<HTMLElement | null>(null);
const titleId = "confirm-dialog-title";
const messageId = "confirm-dialog-message";

useDialog(() => state.open, panel, { onEscape: cancel, initialFocus: () => cancelBtn.value });
</script>
