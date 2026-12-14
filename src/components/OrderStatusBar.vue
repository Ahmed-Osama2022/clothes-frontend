<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../stores/auth';
import { useOrdersStore } from '../stores/orders';
import { useMoney } from '../utils/money';
import OrderStatusPill from '../components/OrderStatusPill.vue';

// ======= SLIM ORDER-STATUS BAR =======
// The customer's whole "dashboard": one thin strip under the navbar showing the
// newest order + its status, expandable to the last few orders. It is the only
// place outside /orders that surfaces the history, and it is fed by
// stores/orders.js (one GET + Reverb pushes — no polling anywhere).
//
// Rendered once in App.vue, right under ConnectivityBanner. Hidden for guests
// and for signed-in customers who have never ordered, so the storefront stays
// clean until there is something to track.
const { locale } = useI18n();
const auth = useAuthStore();
const orders = useOrdersStore();
const { money } = useMoney();

const expanded = ref(false);

const visible = computed(() => auth.isAuthenticated && orders.hasOrders);
const latest = computed(() => orders.latest);

// The collapsed bar already shows the newest order; expanding lists the rest
// (max 5 — "View all" leads to /orders for the full history).
const more = computed(() => orders.orders.slice(1, 5));

const placedOn = (order) => {
  const value = order?.createdAt;
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(date);
};

// ======= LIFECYCLE =======
// Login  -> open the private channel + load the history once.
// Logout -> close the socket and forget the previous customer's orders.
// (`auth.isAuthenticated` flips on sign-in, sign-out and a revoked token.)
const sync = (isAuthenticated) => {
  if (isAuthenticated) {
    orders.connect(auth.user);
    orders.load();
  } else {
    orders.disconnect();
    expanded.value = false;
  }
};

watch(() => auth.isAuthenticated, sync);

onMounted(() => {
  // A reload starts with the session restored from localStorage, so the
  // watcher above never fires — sync manually.
  if (auth.isAuthenticated) sync(true);
});
</script>

<template>
  <!-- ======= SLIM BAR (every route, signed-in customers with orders only) =======
       Edit copy in src/i18n/locales/{en,ar}.js -> `orders.*`.
       Clicking the order number opens /orders (the full history page). -->
  <div v-if="visible" class="border-b border-primary-200 bg-primary-50">
    <div class="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
      <div class="flex min-h-11 items-center gap-3 py-1.5 text-sm">
        <!-- ======= ICON + LATEST ORDER ======= -->
        <i class="pi pi-box shrink-0 text-primary-600" aria-hidden="true"></i>

        <!-- Latest order -> its receipt (/orders/:id); the "View all" link
             below still opens the full history. -->
        <router-link
          :to="latest ? `/orders/${latest.id}` : '/orders'"
          class="min-w-0 flex-1 truncate text-ink-800 transition duration-200 hover:text-primary-700"
        >
          <span class="font-semibold">{{ $t('orders.barLabel') }}</span>
          <template v-if="latest">
            <span class="mx-1.5 text-ink-400" aria-hidden="true">·</span>
            <span class="font-mono text-xs">{{ latest.number || `#${latest.id}` }}</span>
            <OrderStatusPill :status="latest.status" size="xs" class="ms-2" />
          </template>
          <!-- Desktop only: keeps the strip informative without wrapping. -->
          <span v-if="orders.activeCount > 0" class="ms-2 hidden text-xs text-ink-500 sm:inline">
            {{ $t('orders.barActive', { count: orders.activeCount }) }}
          </span>
        </router-link>

        <!-- ======= ACTIONS ======= -->
        <router-link
          to="/orders"
          class="hidden shrink-0 rounded-md px-2.5 py-1 text-xs font-semibold text-primary-700 transition duration-200 hover:bg-primary-100 active:scale-90 sm:inline-block"
        >
          {{ $t('orders.viewAll') }}
        </router-link>

        <button
          v-if="orders.orders.length > 1"
          type="button"
          class="shrink-0 rounded-md p-1 text-primary-700 transition duration-200 hover:bg-primary-100 active:scale-90"
          :aria-expanded="expanded"
          :aria-label="expanded ? $t('orders.hideList') : $t('orders.showList')"
          @click="expanded = !expanded"
        >
          <i class="pi text-xs" :class="expanded ? 'pi-chevron-up' : 'pi-chevron-down'" aria-hidden="true"></i>
        </button>
      </div>

      <!-- ======= EXPANDED: RECENT ORDERS =======
           Compact rows (number + date + status + total). The full receipts with
           line items live on /orders (src/views/OrdersView.vue). -->
      <ul v-if="expanded" class="divide-y divide-primary-200/60 border-t border-primary-200/60 pb-1">
        <li v-for="order in more" :key="order.id">
          <router-link
            :to="`/orders/${order.id}`"
            class="flex items-center gap-3 py-1.5 text-xs text-ink-700 transition duration-200 hover:text-primary-700"
          >
            <span class="font-mono">{{ order.number || `#${order.id}` }}</span>
            <span class="hidden text-ink-400 sm:inline">{{ placedOn(order) }}</span>
            <OrderStatusPill :status="order.status" size="xs" />
            <span class="ms-auto font-semibold text-ink-800">{{ money(order.totalAmount) }}</span>
          </router-link>
        </li>
      </ul>
    </div>
  </div>
</template>
