import { defineStore } from "pinia";
import { ref } from "vue";
import { fetchChargeNotes, saveChargeNote } from "@/shared/api/client";
import { useAuthStore } from "@/shared/stores/auth";
import { chargeNoteKey, chargeNotesMap } from "@core/spending/chargeNotes";
import type { Transaction } from "@/shared/types";

/**
 * Your own notes on single charges. They change no amount, so they are read once and shown
 * wherever a charge is listed, instead of being built into the reports.
 */
export const useChargeNotesStore = defineStore("chargeNotes", () => {
  const notes = ref(new Map<string, string>());
  let loadedFor = "";
  let pending: Promise<void> | null = null;

  function sessionKey(): string {
    const auth = useAuthStore();
    return `${auth.isDemo}:${auth.token ?? ""}`;
  }

  /** Load once per sign-in; a failed read leaves the list empty (notes are a nice-to-have). */
  function ensure(force = false): Promise<void> {
    const key = sessionKey();
    if (!force && loadedFor === key) return Promise.resolve();
    if (!force && pending) return pending;
    const auth = useAuthStore();
    pending = fetchChargeNotes(auth.isDemo, auth.token || undefined)
      .then((res) => {
        if (sessionKey() !== key) return;
        notes.value = chargeNotesMap(res.entries);
        loadedFor = key;
      })
      .catch(() => undefined)
      .finally(() => {
        pending = null;
      });
    return pending;
  }

  function noteFor(tx: Pick<Transaction, "date" | "merchant_he" | "amount">): string {
    return notes.value.get(chargeNoteKey(tx)) ?? "";
  }

  async function save(tx: Pick<Transaction, "date" | "merchant_he" | "amount">, text: string): Promise<string> {
    const res = await saveChargeNote(tx, text, useAuthStore().token || undefined);
    const next = new Map(notes.value);
    if (res.text) next.set(res.key, res.text);
    else next.delete(res.key);
    notes.value = next;
    return res.text;
  }

  function invalidate() {
    loadedFor = "";
  }

  return { notes, ensure, noteFor, save, invalidate };
});
