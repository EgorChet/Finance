import { defineStore } from "pinia";
import { ref, computed, watch } from "vue";
import { authStatus, fetchAuthMe, login as apiLogin, setDemoActive } from "@/shared/api/client";
import { hydratePaceSettings } from "@/shared/settings/paceSettingsSync";
import type { HouseholdUserId } from "@/shared/types";
import {
  DEFAULT_HOUSEHOLD_USERS,
  DEMO_USER_LABELS,
  UI_USER_LABELS,
  householdUsersForUi,
  userIdFromToken,
  userLabel as labelForUser,
} from "@/shared/utils/users";

const TOKEN_KEY = "finance_auth_token";

export const useAuthStore = defineStore("auth", () => {
  const token = ref<string | null>(localStorage.getItem(TOKEN_KEY));
  const isDemo = ref(!token.value);
  const demoAsOf = ref<string | null>(null);
  const authRequired = ref(false);
  const loading = ref(false);
  const error = ref("");
  const userId = ref<HouseholdUserId | null>(token.value ? userIdFromToken(token.value) : null);
  const householdUsers = ref(DEFAULT_HOUSEHOLD_USERS);
  const userLabel = ref(userId.value ? labelForUser(userId.value) : "");

  // The demo is answered in the browser; its edits stay on this device.
  watch(isDemo, (demo) => setDemoActive(demo), { immediate: true });

  const isAuthenticated = computed(() => Boolean(token.value) && !isDemo.value);
  /** Both household members can label, split, exclude, upload and sync — and anyone can try it all in the demo. */
  const canEdit = computed(() => true);
  /** The budget (periods, recurring and one-time charges) is Egor's; the API enforces this too. */
  const canEditBudget = computed(() => isDemo.value || userId.value !== "julia");
  /** Hide or disable every edit control: demo data only. */
  const readOnly = computed(() => !canEdit.value);

  function syncUiUsers() {
    householdUsers.value = householdUsersForUi();
    if (userId.value) {
      userLabel.value = labelForUser(userId.value);
    }
  }

  function applySession(next: {
    token?: string | null;
    user?: HouseholdUserId;
    demo?: boolean;
  }) {
    if (next.demo) {
      token.value = null;
      isDemo.value = true;
      userId.value = "egor";
      userLabel.value = labelForUser("egor", DEMO_USER_LABELS);
      localStorage.removeItem(TOKEN_KEY);
      return;
    }
    if (next.token) {
      token.value = next.token;
      localStorage.setItem(TOKEN_KEY, next.token);
    }
    isDemo.value = false;
    demoAsOf.value = null;
    const resolvedUser = next.user ?? userIdFromToken(next.token ?? null) ?? "egor";
    void hydratePaceSettings(token.value, false, resolvedUser !== "julia");
    userId.value = resolvedUser;
    userLabel.value = labelForUser(resolvedUser);
    syncUiUsers();
  }

  async function checkStatus() {
    const status = await authStatus();
    authRequired.value = status.auth_required;
    if (!status.auth_required) {
      isDemo.value = false;
    }
  }

  async function refreshMe() {
    if (!token.value || isDemo.value) return;
    try {
      const me = await fetchAuthMe(token.value);
      userId.value = me.user;
      userLabel.value = labelForUser(me.user);
      syncUiUsers();
    } catch {
      const fromToken = userIdFromToken(token.value);
      if (fromToken) {
        userId.value = fromToken;
        userLabel.value = labelForUser(fromToken);
      }
    }
  }

  async function login(password: string, username: string) {
    loading.value = true;
    error.value = "";
    try {
      const res = await apiLogin(password, username.trim());
      applySession({
        token: res.token,
        user: res.user,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/unknown name/i.test(msg)) {
        error.value = "Unknown name";
      } else if (/sign-in unavailable/i.test(msg)) {
        error.value = "Sign-in is not configured on the server yet.";
      } else if (/too many sign-in attempts/i.test(msg)) {
        error.value = "Too many sign-in attempts. Try again in a few minutes.";
      } else if (/server error/i.test(msg)) {
        error.value = "Server error. Try again in a minute.";
      } else if (/fetch|network|failed|load/i.test(msg)) {
        error.value = "Could not reach the server — check your connection and try again.";
      } else {
        error.value = "Wrong password";
      }
      throw e;
    } finally {
      loading.value = false;
    }
  }

  function enterDemo() {
    applySession({ demo: true });
    demoAsOf.value = null;
    householdUsers.value = (
      Object.entries(DEMO_USER_LABELS) as [HouseholdUserId, string][]
    ).map(([id, label]) => ({ id, label }));
    userLabel.value = labelForUser("egor", DEMO_USER_LABELS);
  }

  function logout() {
    applySession({ demo: true });
    demoAsOf.value = null;
    householdUsers.value = (
      Object.entries(DEMO_USER_LABELS) as [HouseholdUserId, string][]
    ).map(([id, label]) => ({ id, label }));
  }

  function labelFor(id: HouseholdUserId | null | undefined): string {
    return labelForUser(id, isDemo.value ? DEMO_USER_LABELS : UI_USER_LABELS);
  }

  return {
    canEdit,
    canEditBudget,
    readOnly,
    token,
    isDemo,
    demoAsOf,
    authRequired,
    loading,
    error,
    userId,
    userLabel,
    householdUsers,
    isAuthenticated,
    checkStatus,
    refreshMe,
    login,
    enterDemo,
    logout,
    labelFor,
  };
});
