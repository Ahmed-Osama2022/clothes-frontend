<script setup>
import { computed, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../stores/auth';
import { useOrdersStore } from '../stores/orders';
import { useMoney } from '../utils/money';
import ErrorState from '../components/ErrorState.vue';
import OrderItemThumb from '../components/OrderItemThumb.vue';
import OrderStatusPill from '../components/OrderStatusPill.vue';
import SkeletonBlock from '../components/skeletons/SkeletonBlock.vue';

// ======= MY ORDERS (route: /orders, requiresAuth) =======
// The customer's small history page — deliberately not a dashboard: a header,
// the live indicator, then one card per order with its items and status.
//
// Data: stores/orders.js -> GET /orders (scoped to the signed-in customer by
// the API) + the Reverb push from OrderStatusChanged. A status change lands here
// without a reload, and the slim bar in App.vue reads the same store.
const { locale } = useI18n();
const auth = useAuthStore();
const orders = useOrdersStore();
const { money } = useMoney();

// Skeletons only on the very first load; a later refresh keeps the list visible.
const loading = computed(() => orders.loading && !orders.loaded && !orders.orders.length);
const failed = computed(() => Boolean(orders.error) && !orders.orders.length);

const formatDate = (value, withTime = false) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale.value, {
    dateStyle: 'medium',
    ...(withTime ? { timeStyle: 'short' } : {}),
  }).format(date);
};

// Frozen snapshots first: an order must still render after the product is
// renamed or removed (see OrderItemResource). `product.title` is the localized
// current title when the row still exists.
const lineName = (line) => line.product?.title || line.productName || '';
const lineVariant = (line) => {
  const localized = [line.variant?.color, line.variant?.size].filter(Boolean).join(' / ');
  return localized || line.variantLabel || '';
};

onMounted(() => {
  // Arriving from the navbar/bar can be the first contact with the store, and
  // a language switch makes the item titles stale — `load()` refetches in both
  // cases and is a no-op otherwise.
  if (auth.isAuthenticated) orders.load();
});
</script>

<template>
  <!-- ======= MY ORDERS PAGE =======
       Route: /orders (guard: meta.requiresAuth -> guests go to /login).
       Copy lives in src/i18n/locales/{en,ar}.js -> `orders.*`.
       Status badge colours come from src/utils/orderStatus.js (shared with
       OrderStatusBar.vue so the two never diverge). -->
  <main class="bg-snow-100">
    <section class="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <!-- ======= HEADER (static, safe for AOS) ======= -->
      <header class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between" data-aos="fade-up">
        <div>
          <h1 class="text-2xl font-bold text-ink-900 sm:text-3xl">{{ $t('orders.title') }}</h1>
          <p class="mt-1 text-sm text-ink-500">{{ $t('orders.subtitle') }}</p>
        </div>

        <div class="flex items-center gap-3">
          <!-- ======= LIVE INDICATOR =======
               Only while the Reverb socket is subscribed; a missing socket key
               hides it instead of promising updates that cannot arrive. -->
          <span
            v-if="orders.live"
            class="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200"
            :title="$t('orders.liveHint')"
          >
            <span class="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" aria-hidden="true"></span>
            {{ $t('orders.live') }}
          </span>

          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-md border border-ink-200 bg-snow-50 px-3 py-1.5 text-xs font-semibold text-ink-700 transition duration-200 hover:bg-snow-200 active:scale-90"
            :disabled="orders.loading"
            @click="orders.retry()"
          >
            <i class="pi pi-refresh text-[11px]" :class="{ 'animate-spin': orders.loading }" aria-hidden="true"></i>
            {{ $t('orders.refresh') }}
          </button>
        </div>
      </header>

      <!-- ======= SKELETON (first load) ======= -->
      <div v-if="loading" class="mt-6 space-y-4" role="status" aria-live="polite">
        <span class="sr-only">{{ $t('loading.placeholder') }}</span>
        <div v-for="index in 2" :key="index" class="rounded-xl border border-ink-100 bg-snow-50 p-5">
          <div class="flex items-center justify-between gap-4">
            <SkeletonBlock class="h-5 w-40" />
            <SkeletonBlock class="h-6 w-20 rounded-full" />
          </div>
          <SkeletonBlock class="mt-4 h-4 w-3/4" />
          <SkeletonBlock class="mt-2 h-4 w-1/2" />
          <SkeletonBlock class="mt-4 h-4 w-28 ms-auto" />
        </div>
      </div>

      <!-- ======= ERROR (network / 5xx -> retry, never the 404 page) ======= -->
      <div v-else-if="failed" class="mt-6">
        <ErrorState
          :message="orders.error.message"
          :offline="orders.isUnavailable"
          :auto-retry="orders.isUnavailable ? 15 : 0"
          @retry="orders.retry()"
        />
      </div>

      <!-- ======= EMPTY ======= -->
      <div
        v-else-if="!orders.hasOrders"
        class="mt-10 rounded-xl border border-dashed border-ink-200 bg-snow-50 px-6 py-14 text-center"
      >
        <i class="pi pi-box text-3xl text-ink-300" aria-hidden="true"></i>
        <h2 class="mt-3 text-lg font-semibold text-ink-900">{{ $t('orders.emptyTitle') }}</h2>
        <p class="mx-auto mt-1 max-w-md text-sm text-ink-500">{{ $t('orders.emptyHint') }}</p>
        <router-link
          to="/shop"
          class="mt-5 inline-block rounded-md bg-primary-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition duration-200 hover:bg-primary-700 active:scale-90"
        >
          {{ $t('orders.emptyCta') }}
        </router-link>
      </div>

      <!-- ======= ORDER CARDS =======
           Newest first (GET /orders). Each card keeps the frozen line snapshots
           so the receipt survives catalog changes. -->
      <ul v-else class="mt-6 space-y-4">
        <li
          v-for="order in orders.orders"
          :key="order.id"
          class="rounded-xl border border-ink-100 bg-snow-50 shadow-sm"
        >
          <!-- Header row: number + status -->
          <div class="flex flex-wrap items-center gap-3 border-b border-ink-100 px-5 py-3">
            <!-- Number opens the full receipt (/orders/:id): photos, totals,
                 progress. -->
            <router-link
              :to="`/orders/${order.id}`"
              class="font-mono text-sm font-semibold text-ink-900 transition duration-200 hover:text-primary-700"
            >
              {{ order.number || `#${order.id}` }}
            </router-link>
            <OrderStatusPill :status="order.status" />
            <span v-if="order.createdAt" class="ms-auto text-xs text-ink-400">
              {{ $t('orders.placedOn', { date: formatDate(order.createdAt) }) }}
            </span>
          </div>

          <!-- Items -->
          <ul class="divide-y divide-ink-100">
            <li
              v-for="line in order.items || []"
              :key="line.id"
              class="flex items-center gap-3 px-5 py-2.5 text-sm"
            >
              <!-- Snapshot photo (lazy, 64×80, resized at the image host). A
                   deleted product/file falls back to a neutral tile. -->
              <OrderItemThumb :src="line.image" :alt="lineName(line)" size="md" />
              <div class="min-w-0 flex-1">
                <p class="truncate font-medium text-ink-800">{{ lineName(line) }}</p>
                <p class="mt-0.5 truncate text-xs text-ink-400">
                  {{ lineVariant(line) }}
                  <span v-if="line.sku" class="ms-1.5">· {{ line.sku }}</span>
                </p>
              </div>
              <span class="shrink-0 text-xs text-ink-500">× {{ line.quantity }}</span>
              <span class="w-24 shrink-0 text-end text-sm font-semibold text-ink-800">
                {{ money(line.lineTotal) }}
              </span>
            </li>
          </ul>

          <!-- Footer: totals (server-computed, never re-added client-side) -->
          <div class="flex flex-wrap items-center justify-between gap-2 border-t border-ink-100 px-5 py-3 text-sm">
            <span class="text-xs text-ink-500">
              {{ $t('orders.itemsCount', { count: order.itemsCount ?? (order.items?.length || 0) }) }}
              <template v-if="order.shippingLabel">
                · {{ $t('orders.shippingVia', { zone: order.shippingLabel }) }}
              </template>
            </span>
            <span class="flex items-center gap-3">
              <router-link
                :to="`/orders/${order.id}`"
                class="rounded-md px-2 py-1 text-xs font-semibold text-primary-700 transition duration-200 hover:bg-primary-100 active:scale-90"
              >
                {{ $t('orders.detail.viewDetails') }}
              </router-link>
              <span class="font-semibold text-ink-900">
                {{ $t('orders.total') }}: {{ money(order.totalAmount) }}
              </span>
            </span>
          </div>
        </li>
      </ul>
    </section>
  </main>
</template>
