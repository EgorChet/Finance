<template>
  <Teleport to="body">
    <!-- The live region is always there: screen readers skip one that appears together with its text. -->
    <div role="status" aria-live="polite">
      <Transition name="app-toast">
        <div v-if="toastState.message" :key="toastState.id" class="app-toast">
          <span class="app-toast-text">{{ toastState.message }}</span>
          <button v-if="toastState.action" type="button" class="app-toast-action" @click="runToastAction">
            {{ toastState.action }}
          </button>
        </div>
      </Transition>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { runToastAction, toastState } from "@/shared/composables/useToast";
</script>
