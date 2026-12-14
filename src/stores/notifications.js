import { defineStore } from 'pinia';
import { i18n } from '../i18n';
import { permissionState, requestPermission, showNotification } from '../lib/notifications';
import { orderStatusLabel } from '../utils/orderStatus';
import { useToastStore } from './toast';

// ======= NOTIFICATIONS STORE (browser Notification permission) =======
// Owns the single piece of state behind "enable browser notifications":
// the permission the browser reports, whether the customer waved the prompt
// away, and the helper that turns an order push into an OS notification.
//
// Why a store and not just a composable: the prompt (NotificationPrompt.vue)
// and the order pushes (stores/orders.js) are in different components, and the
// dismissal has to survive route changes while the customer browses.
//
// Re-prompting policy: the dismissal lives in sessionStorage and is cleared on
// logout, so every new sign-in asks again (as requested) — but never twice
// during the same session, and never once the customer granted or blocked the
// permission (only `default` is askable).
const DISMISS_KEY = 'order_notifications_dismissed';

export const useNotificationsStore = defineStore('notifications', {
  state: () => ({
    // 'unsupported' | 'default' | 'granted' | 'denied'
    permission: permissionState(),
    // True while the browser's permission dialog is open.
    asking: false,
    // Set by "Not now"; kept in sessionStorage so a reload does not nag.
    dismissed: sessionStorage.getItem(DISMISS_KEY) === '1',
  }),
  getters: {
    supported: (state) => state.permission !== 'unsupported',
    // The OS shows our notification without asking again.
    granted: (state) => state.permission === 'granted',
    // Blocked from the site settings — the prompt cannot fix this, so hide it.
    blocked: (state) => state.permission === 'denied',
    // The only state worth a prompt: supported, never decided, not dismissed.
    canAsk: (state) => state.permission === 'default' && !state.dismissed,
  },
  actions: {
    /**
     * Re-read the browser's answer. Called when the prompt mounts and after a
     * customer comes back from the browser's site settings.
     */
    sync() {
      this.permission = permissionState();
    },

    /**
     * Show the browser permission dialog. Must run inside a click handler.
     * Returns the resulting permission so the UI can react immediately.
     */
    async ask() {
      if (this.asking || !this.supported || this.permission !== 'default') return this.permission;

      this.asking = true;

      try {
        this.permission = await requestPermission();
      } finally {
        this.asking = false;
      }

      const toast = useToastStore();
      const t = (key) => i18n.global.t(key);

      if (this.permission === 'granted') {
        toast.success(t('orders.notifications.enabled'));
      } else if (this.permission === 'denied') {
        // The customer can still undo it, just not from here.
        toast.info(t('orders.notifications.blocked'));
      }

      return this.permission;
    },

    /**
     * "Not now" — hide the banner for the rest of this session.
     */
    dismiss() {
      this.dismissed = true;
      sessionStorage.setItem(DISMISS_KEY, '1');
    },

    /**
     * Fire an OS notification for a status push. No-op unless the customer
     * granted the permission; clicking it opens the order receipt.
     *
     * `tag` is per order, so several status changes on one order replace each
     * other in the OS tray instead of stacking up.
     */
    notifyOrderStatus({ orderId, number, status }) {
      if (!this.granted) return null;

      const t = (key, params) => i18n.global.t(key, params ?? {});

      return showNotification({
        title: t('orders.notifications.title', {
          number: number || `#${orderId}`,
          status: orderStatusLabel(t, status),
        }),
        body: t('orders.notifications.body'),
        tag: `order-${orderId}`,
        url: `/orders/${orderId}`,
      });
    },

    /**
     * Logout / user switch: forget the dismissal so the next sign-in is asked
     * again, and re-read the permission (another tab may have changed it).
     */
    reset() {
      sessionStorage.removeItem(DISMISS_KEY);
      this.dismissed = false;
      this.asking = false;
      this.sync();
    },
  },
});
