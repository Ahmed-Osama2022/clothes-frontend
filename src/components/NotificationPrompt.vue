<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useAuthStore } from '../stores/auth';
import { useNotificationsStore } from '../stores/notifications';

// ======= BROWSER-NOTIFICATION PROMPT =======
// Asks the signed-in customer to enable OS notifications, so an order-status
// push (App/Events/OrderStatusChanged.php -> stores/orders.js) can reach them
// even when the shop tab is in the background.
//
// Rules (see src/stores/notifications.js for the state):
//   * only when signed in, only in a real browser, only while the permission is
//     still `default` (never asked) and not dismissed this session;
//   * asked again after every login/register: the dismissal is cleared on logout
//     and the localStorage token is gone, so a fresh session re-asks;
//   * never nagging: "Not now" hides it until the next sign-in, and a granted or
//     blocked permission hides it for good (the browser owns the decision then).
//
// A short delay keeps the banner from jumping in during the sign-in redirect —
// it follows the customer into the app instead of flashing on the auth page.
const DELAY_MS = 1200;

const auth = useAuthStore();
const notifications = useNotificationsStore();

const shown = ref(false);
let timer = null;

const canAsk = computed(() => auth.isAuthenticated && notifications.canAsk);

const clearTimer = () => {
  if (timer) clearTimeout(timer);
  timer = null;
};

const schedule = (shouldShow) => {
  clearTimer();

  if (!shouldShow) {
    shown.value = false;
    return;
  }

  timer = setTimeout(() => {
    // Re-check: the customer may have signed out during the delay.
    shown.value = canAsk.value;
  }, DELAY_MS);
};

watch(canAsk, schedule, { immediate: true });

// ======= LOGOUT / TOKEN REVOCATION =======
// Reset AFTER the session is gone: the next sign-in must be asked again even if
// this customer dismissed the banner a minute ago.
watch(
  () => auth.isAuthenticated,
  (isAuthenticated) => {
    notifications.sync();
    if (!isAuthenticated) notifications.reset();
  },
);

// Another tab (or the browser's site settings) may change the permission while
// this tab sits open — return from the settings tab and we re-read it.
const handleVisibility = () => {
  if (document.visibilityState === 'visible') notifications.sync();
};

onMounted(() => document.addEventListener('visibilitychange', handleVisibility));
onUnmounted(() => {
  clearTimer();
  document.removeEventListener('visibilitychange', handleVisibility);
});
</script>

<template>
  <!-- ======= SLIM ASK BAR (under the order strip) =======
       Copy: src/i18n/locales/{en,ar}.js -> `orders.notifications.*`. -->
  <div v-if="shown" class="border-b border-primary-200 bg-primary-50">
    <div
      class="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8"
    >
      <p class="flex items-start gap-2 text-primary-900">
        <i class="pi pi-bell text-sm text-primary-600" aria-hidden="true"></i>
        <span>
          <span class="font-semibold">{{ $t('orders.notifications.promptTitle') }}</span>
          {{ $t('orders.notifications.promptBody') }}
        </span>
      </p>

      <div class="flex items-center gap-2 ps-6 sm:ps-0">
        <button
          type="button"
          class="rounded-md bg-primary-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition duration-200 hover:bg-primary-700 disabled:opacity-60 active:scale-90"
          :disabled="notifications.asking"
          @click="notifications.ask()"
        >
          {{ notifications.asking ? $t('orders.notifications.requesting') : $t('orders.notifications.enable') }}
        </button>
        <button
          type="button"
          class="rounded-md px-2.5 py-1.5 text-xs font-medium text-primary-700 transition duration-200 hover:bg-primary-100 active:scale-90"
          @click="notifications.dismiss()"
        >
          {{ $t('orders.notifications.notNow') }}
        </button>
      </div>
    </div>
  </div>
</template>
