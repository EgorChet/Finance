import { nextTick, onScopeDispose, toValue, watch, type MaybeRefOrGetter, type Ref } from "vue";

/**
 * What every dialog and sheet needs besides its looks: focus moves in on open, Tab stays inside, focus goes back
 * to the opener on close, Escape closes only the top dialog, and the page behind does not scroll while any is open.
 *
 *   const panel = ref<HTMLElement | null>(null);        // the element with role="dialog" and tabindex="-1"
 *   useDialog(() => props.open, panel, { onEscape: close });
 */
export interface DialogOptions {
  /** Escape was pressed while this dialog is the top one. */
  onEscape?: () => void;
  /** Focused on open instead of the dialog itself. Return a text field only on a computer: on a phone it opens the keyboard. */
  initialFocus?: () => HTMLElement | null | undefined;
}

interface Entry {
  panel: Ref<HTMLElement | null>;
  options: DialogOptions;
  /** Where focus goes back to, best first. The later ones are for an opener that sat in a dialog closed since. */
  openers: HTMLElement[];
}

const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]:not([tabindex="-1"])';

/** Open dialogs, the top one last. */
const stack: Entry[] = [];
const openersOf = new WeakMap<Element, HTMLElement[]>();
/** Safari does not focus a tapped button, so the last pressed control stands in for the focused one. */
let lastPressed: HTMLElement | null = null;

const top = (): Entry | undefined => stack[stack.length - 1];

/** Computer with a mouse: a text field may take focus without an on-screen keyboard covering half of the dialog. */
export function hasFinePointer(): boolean {
  return window.matchMedia?.("(hover: hover) and (pointer: fine)").matches ?? false;
}

function focusablesIn(panel: HTMLElement): HTMLElement[] {
  return [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
}

function onKeydown(e: KeyboardEvent) {
  const entry = top();
  if (!entry || e.isComposing) return;
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    entry.options.onEscape?.();
    return;
  }
  const panel = entry.panel.value;
  if (e.key !== "Tab" || !panel) return;
  const items = focusablesIn(panel);
  const active = document.activeElement;
  const edge = e.shiftKey ? items[0] : items[items.length - 1];
  if (items.length && active !== edge && active !== panel && panel.contains(active)) return;
  // On the dialog itself, Tab forward is already right: the browser goes to its first control.
  if (items.length && active === panel && !e.shiftKey) return;
  e.preventDefault();
  (e.shiftKey ? items[items.length - 1] : items[0] ?? panel)?.focus();
}

function findOpeners(): HTMLElement[] {
  const active = document.activeElement;
  const opener = active instanceof HTMLElement && active !== document.body ? active : lastPressed;
  if (!opener?.isConnected) return [];
  const host = opener.closest('[aria-modal="true"]');
  return [opener, ...((host && openersOf.get(host)) ?? [])];
}

function canTakeFocus(el: HTMLElement): boolean {
  if (!el.isConnected || !el.getClientRects().length) return false;
  // A sheet that is sliding out is still in the page; its buttons are not a place to return to.
  const host = el.closest('[aria-modal="true"]');
  return !host || !openersOf.has(host) || stack.some((entry) => entry.panel.value === host);
}

function open(entry: Entry) {
  entry.openers = findOpeners();
  stack.push(entry);
  if (stack.length === 1) {
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeydown, true);
  }
  void nextTick(() => {
    const panel = entry.panel.value;
    if (!panel) return;
    openersOf.set(panel, entry.openers);
    if (top() !== entry || panel.contains(document.activeElement)) return;
    (entry.options.initialFocus?.() ?? panel).focus({ preventScroll: true });
  });
}

function close(entry: Entry) {
  const at = stack.indexOf(entry);
  if (at < 0) return;
  stack.splice(at, 1);
  if (!stack.length) {
    document.body.style.overflow = "";
    window.removeEventListener("keydown", onKeydown, true);
  }
  void nextTick(() => {
    const under = top()?.panel.value;
    if (under?.contains(document.activeElement)) return;
    const target = entry.openers.find((el) => canTakeFocus(el) && (!under || under.contains(el)));
    (target ?? under)?.focus({ preventScroll: true });
  });
}

export function useDialog(
  isOpen: MaybeRefOrGetter<boolean>,
  panel: Ref<HTMLElement | null>,
  options: DialogOptions = {},
): void {
  const entry: Entry = { panel, options, openers: [] };
  watch(() => toValue(isOpen), (value, was) => {
    if (value) open(entry);
    else if (was) close(entry);
  }, { immediate: true });
  onScopeDispose(() => close(entry));
}

/** Remembers how the owner is working: the focus ring (theme.css) is for the keyboard and never shows after a tap. */
function trackInput() {
  const root = document.documentElement;
  window.addEventListener(
    "pointerdown",
    (e) => {
      root.dataset.input = "pointer";
      lastPressed = (e.target as Element | null)?.closest?.<HTMLElement>(FOCUSABLE) ?? null;
    },
    { capture: true, passive: true },
  );
  window.addEventListener("keydown", (e) => {
    // Not Enter or Space: the on-screen keyboard has those too.
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "Tab" || e.key.startsWith("Arrow") || e.key === "Escape") delete root.dataset.input;
  }, true);
}
trackInput();
