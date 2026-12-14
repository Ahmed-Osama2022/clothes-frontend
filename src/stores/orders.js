import { defineStore } from 'pinia';
import { fetchOrder, fetchOrders } from '../api/orders';
import { i18n } from '../i18n';
import { connectEcho, disconnectEcho } from '../lib/echo';
import { useLocaleStore } from './locale';
import { useNotificationsStore } from './notifications';
import { useToastStore } from './toast';
import { ACTIVE_STATUSES, orderStatusLabel } from '../utils/orderStatus';

// ======= CUSTOMER ORDERS STORE (GET /orders + websocket) =======
// A shopper has exactly one interest outside checkout: "where is my order?".
// This store answers it in two halves:
//
//   1. GET /orders — the signed-in customer's own history (the API scopes the
//      list by the bearer token, so no client-side filtering happens here).
//   2. Reverb — the same private channel the backend already uses for admins
//      (`App.Models.User.{id}`), listening for `.order-status-changed`, which
//      app/Events/OrderStatusChanged.php pushes from OrderObserver. No polling:
//      the page makes one request per visit and then only reacts to pushes.
//
// The status is updated in place (label from i18n, so it follows the current
// language) and the customer gets a toast — the slim bar, the orders page and
// the open order detail all render from this state, so one push updates every
// surface at once. If browser notifications are enabled (stores/notifications.js)
// the same push also raises an OS notification, which reaches the customer even
// when the tab is in the background.
const t = (key, params) => i18n.global.t(key, params ?? {});

export const useOrdersStore = defineStore('orders', {
  state: () => ({
    orders: [],
    // Locale of the item titles currently in `orders` (null = nothing loaded).
    locale: null,
    loading: false,
    loaded: false,
    error: null,
    // One order opened on /orders/:id, kept apart from the list: a failed
    // detail request must never empty the history the bar is showing.
    // `currentLoaded` distinguishes "fetched for this order" from "seeded from
    // the list for an instant paint", so a revisit does not refetch.
    current: null,
    currentId: null,
    currentLocale: null,
    currentLoaded: false,
    currentLoading: false,
    currentError: null,
    // Private channel currently subscribed (null = no socket).
    channelName: null,
    // False when the deployment has no Reverb key: the page stays usable, it
    // just cannot receive live status updates.
    live: false,
  }),
  getters: {
    hasOrders: (state) => state.orders.length > 0,
    // Newest order (list comes back newest first) — the one the bar shows.
    latest: (state) => state.orders[0] ?? null,
    // How many orders are still on their way (anything but delivered/cancelled).
    activeCount: (state) => state.orders.filter((order) => ACTIVE_STATUSES.includes(order.status)).length,
    isUnavailable: (state) => ['OFFLINE', 'SERVER'].includes(state.error?.code),
  },
  actions: {
    async load({ force = false } = {}) {
      const { locale } = useLocaleStore();

      // Signed-out visitors should never hit a protected endpoint.
      if (!localStorage.getItem('auth_token')) return;

      if (!force && this.loaded && this.locale === locale) return;

      this.loading = true;
      this.error = null;

      try {
        const orders = await fetchOrders();
        this.orders = Array.isArray(orders) ? orders : [];
        this.locale = locale;
        this.loaded = true;
      } catch (error) {
        // Keep whatever is already on screen: a failed refresh must not wipe
        // the customer's history (and 401 is handled by the axios interceptor).
        this.error = error;
      } finally {
        this.loading = false;
      }
    },

    retry() {
      return this.load({ force: true });
    },

    /**
     * Subscribe to the signed-in customer's private channel and fetch the
     * history. Safe to call on every mount — a second call is a no-op.
     */
    connect(user) {
      if (!user?.id) return;

      if (this.channelName) return;

      const echo = connectEcho(localStorage.getItem('auth_token'));

      if (!echo) {
        // No Reverb key configured: keep the order list, drop the live part.
        this.live = false;
        return;
      }

      const channelName = `App.Models.User.${user.id}`;
      this.channelName = channelName;
      this.live = true;

      // Dot prefix = custom event name (Echo namespaces framework events).
      echo.private(channelName).listen('.order-status-changed', (payload) => this.applyStatusChange(payload));
    },

    /**
     * Load one order for the detail page (GET /orders/{id}).
     *
     * The list is not always there (a bookmarked /orders/12, a notification
     * click, a hard reload), so this endpoint is the page's source of truth.
     * When the list already holds the row it is painted immediately and the
     * request only refreshes it — instant render, no blank screen.
     */
    async loadOrder(id, { force = false } = {}) {
      if (!localStorage.getItem('auth_token')) return;

      const key = String(id);
      const { locale } = useLocaleStore();

      // Same order, already fetched, same language -> nothing to do.
      if (!force && this.currentId === key && this.currentLoaded && this.currentLocale === locale) return;

      const cached = this.orders.find((order) => String(order.id) === key);

      if (cached && (this.currentId !== key || !this.current)) {
        this.current = cached;
      }

      this.currentId = key;
      this.currentLoading = true;
      this.currentError = null;

      try {
        this.current = await fetchOrder(key);
        this.currentLoaded = true;
        this.currentLocale = locale;
      } catch (error) {
        this.currentError = error;

        // 404 (deleted order) or 403 (someone else's): drop whatever was on
        // screen and let the page explain it. An outage keeps the seed above.
        if (error.code === 'NOT_FOUND' || error.status === 403) {
          this.current = null;
          this.currentLoaded = false;
        }
      } finally {
        this.currentLoading = false;
      }
    },

    retryOrder(id) {
      return this.loadOrder(id, { force: true });
    },

    /**
     * The backend told us an order moved. Update the cached row in place so the
     * bar, the list and the open detail page re-render without a request, then
     * notify the customer: an OS notification (when they enabled it) plus a
     * toast when the tab is actually visible — one is enough there, but the OS
     * one is what proves the feature works while browsing.
     */
    applyStatusChange(payload) {
      const orderId = Number(payload?.orderId);
      const order = this.orders.find((item) => Number(item.id) === orderId);

      if (order) {
        order.status = payload.status;
        if (payload.updatedAt) order.updatedAt = payload.updatedAt;
      }

      // The detail page holds its own copy (it can be open without the list).
      if (this.current && Number(this.current.id) === orderId) {
        this.current.status = payload.status;
        if (payload.updatedAt) this.current.updatedAt = payload.updatedAt;
      }

      useNotificationsStore().notifyOrderStatus({
        orderId,
        number: payload?.number,
        status: payload?.status,
      });

      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        // The OS notification already told them; a toast would be invisible.
        return;
      }

      const toast = useToastStore();
      toast.success(
        t('orders.statusChanged', {
          number: payload?.number || '',
          status: orderStatusLabel(t, payload?.status),
        }),
      );
    },

    /**
     * Drop the socket on logout/user switch. The cached list is cleared too, so
     * the next customer never sees the previous one's orders.
     */
    disconnect() {
      disconnectEcho();
      this.channelName = null;
      this.live = false;
      this.reset();
    },

    reset() {
      this.orders = [];
      this.locale = null;
      this.loaded = false;
      this.loading = false;
      this.error = null;
      this.current = null;
      this.currentId = null;
      this.currentLocale = null;
      this.currentLoaded = false;
      this.currentLoading = false;
      this.currentError = null;
    },
  },
});
