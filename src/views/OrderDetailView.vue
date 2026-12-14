<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { useOrdersStore } from '../stores/orders';
import { useMoney } from '../utils/money';
import { thumbUrl } from '../utils/image';
import OrderStatusPill from '../components/OrderStatusPill.vue';
import OrderItemThumb from '../components/OrderItemThumb.vue';
import ErrorState from '../components/ErrorState.vue';
import SkeletonBlock from '../components/skeletons/SkeletonBlock.vue';

// ======= ORDER DETAIL (route: /orders/:id, requiresAuth) =======
// One receipt per page, fed by a single GET /orders/{id}. Deliberately isolated
// from the catalog: the line photos, names, variants and prices are the frozen
// snapshots taken at checkout, so nothing here breaks when an admin renames or
// deletes a product, or reorders a gallery.
//
// Server load, on purpose:
//   * one request per visit (`loadOrder`), no polling — status changes arrive
//     over the same Reverb channel as the list/bar;
//   * the request is skipped when the list already has this order and the
//     language has not changed (instant paint from cache instead);
//   * photos are lazy-loaded thumbnails (src/components/OrderItemThumb.vue) and
//     the zoom view asks the image host for a ~720px rendition, never the
//     original.
const { t, locale } = useI18n();
const route = useRoute();
const orders = useOrdersStore();
const { money } = useMoney();

const orderId = computed(() => String(route.params.id || ''));

// The store keeps the last opened order in `current`; the route is the source
// of truth for WHICH order, so everything below is derived from this match (a
// stale copy of the previous order must never render on a new id).
const order = computed(() => (orders.current && String(orders.current.id) === orderId.value ? orders.current : null));
const lines = computed(() => order.value?.items || []);

// First load of this order. While it runs we show the skeleton; if the list
// already had the row we render it immediately and refresh in the background.
const loading = computed(() => orders.currentLoading && !order.value);
const failed = computed(() => Boolean(orders.currentError) && !order.value);
const offline = computed(() => ['OFFLINE', 'SERVER'].includes(orders.currentError?.code));
// 404 = deleted / wrong id, 403 = someone else's order. Both are "not yours to
// see", so they share one friendly panel instead of the raw API message.
const missing = computed(
  () => !order.value && (orders.currentError?.code === 'NOT_FOUND' || orders.currentError?.status === 403),
);

const statusLabel = (status) => t(`orders.status.${status}`);

// ======= LIFECYCLE =======
// Load on mount and whenever the id changes (notification click on another
// order, back/forward). A language switch re-runs it too: product/variant names
// are localized by the API, so the cached snapshot would be in the old language.
const sync = () => {
  orders.loadOrder(orderId.value);
};

onMounted(sync);
watch([orderId, locale], sync);

// ======= DATE / LINE HELPERS =======
const formatDate = (value, withTime = false) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale.value, {
    dateStyle: 'medium',
    ...(withTime ? { timeStyle: 'short' } : {}),
  }).format(date);
};

// Frozen snapshot first (works after the product is gone), live localized title
// when the row still exists.
const lineName = (line) => line.product?.title || line.productName || '';
const lineVariant = (line) => {
  const localized = [line.variant?.color, line.variant?.size].filter(Boolean).join(' / ');
  return localized || line.variantLabel || '';
};

// ======= STATUS TIMELINE =======
// Mirrors Order::STATUSES minus `cancelled`, which is a terminal side branch and
// gets its own notice instead of a step.
const FLOW = ['pending', 'processing', 'shipped', 'delivered'];
const currentStep = computed(() => FLOW.indexOf(order.value?.status || ''));
const cancelled = computed(() => order.value?.status === 'cancelled');

const stepState = (index) => {
  if (currentStep.value < 0) return 'idle';
  if (index < currentStep.value) return 'done';
  if (index === currentStep.value) return 'current';
  return 'idle';
};

// ======= PHOTO ZOOM =======
// Clicking a line photo opens an overlay with a mid-size rendition (≈720px).
// Escape or a backdrop click closes it; the body scroll is locked while open.
const zoomed = ref(null); // { src, alt }
const zoomSrc = computed(() =>
  zoomed.value?.src ? thumbUrl(zoomed.value.src, { width: 720, height: 900, quality: 80 }) : '',
);

const lockScroll = (on) => {
  if (typeof document === 'undefined') return;
  document.body.style.overflow = on ? 'hidden' : '';
};

const openZoom = (line) => {
  if (!line.image) return;
  zoomed.value = { src: line.image, alt: t('orders.detail.imageAlt', { name: lineName(line) }) };
};

const closeZoom = () => {
  zoomed.value = null;
};

const onKeydown = (event) => {
  if (event.key === 'Escape') closeZoom();
};

watch(zoomed, (value) => {
  lockScroll(Boolean(value));
  if (value) window.addEventListener('keydown', onKeydown);
  else window.removeEventListener('keydown', onKeydown);
});

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown);
  lockScroll(false);
});
</script>

<template>
  <main class="bg-snow-100">
    <section class="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <!-- ======= BACK LINK (the receipt is a dead end; always offer the way out) ======= -->
      <router-link
        to="/orders"
        class="inline-flex items-center gap-1.5 text-sm font-medium text-ink-500 transition duration-200 hover:text-primary-700"
      >
        <i class="pi pi-arrow-left text-xs rtl:rotate-180" aria-hidden="true"></i>
        {{ $t('orders.detail.backToOrders') }}
      </router-link>

      <!-- ======= SKELETON (first load of this order) ======= -->
      <div v-if="loading" class="mt-4 space-y-4" role="status" aria-live="polite">
        <span class="sr-only">{{ $t('loading.placeholder') }}</span>
        <div class="rounded-xl border border-ink-100 bg-snow-50 p-5">
          <div class="flex items-center justify-between gap-4">
            <SkeletonBlock class="h-6 w-44" />
            <SkeletonBlock class="h-6 w-20 rounded-full" />
          </div>
          <SkeletonBlock class="mt-4 h-4 w-1/3" />
        </div>
        <div class="rounded-xl border border-ink-100 bg-snow-50 p-5">
          <div v-for="index in 2" :key="index" class="flex items-center gap-4 py-3">
            <SkeletonBlock class="h-[120px] w-24 rounded-lg" />
            <div class="flex-1 space-y-2">
              <SkeletonBlock class="h-4 w-2/3" />
              <SkeletonBlock class="h-3 w-1/3" />
            </div>
            <SkeletonBlock class="h-4 w-16" />
          </div>
        </div>
      </div>

      <!-- ======= NOT FOUND / NOT YOURS ======= -->
      <div
        v-else-if="missing"
        class="mt-6 rounded-xl border border-dashed border-ink-200 bg-snow-50 px-6 py-14 text-center"
      >
        <i class="pi pi-search text-3xl text-ink-300" aria-hidden="true"></i>
        <h1 class="mt-3 text-lg font-semibold text-ink-900">{{ $t('orders.detail.notFoundTitle') }}</h1>
        <p class="mx-auto mt-1 max-w-md text-sm text-ink-500">{{ $t('orders.detail.notFoundHint') }}</p>
        <router-link
          to="/orders"
          class="mt-5 inline-block rounded-md bg-primary-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition duration-200 hover:bg-primary-700 active:scale-90"
        >
          {{ $t('orders.detail.backCta') }}
        </router-link>
      </div>

      <!-- ======= OUTAGE (keep the page, offer retry) ======= -->
      <div v-else-if="failed" class="mt-6">
        <ErrorState
          :message="orders.currentError?.message"
          :offline="offline"
          :auto-retry="offline ? 15 : 0"
          @retry="orders.retryOrder(orderId)"
        />
      </div>

      <!-- ======= RECEIPT ======= -->
      <template v-else-if="order">
        <!-- Header: number + status + placed date -->
        <header class="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-ink-100 bg-snow-50 px-5 py-4 shadow-sm">
          <div class="min-w-0">
            <p class="text-xs uppercase tracking-wide text-ink-400">{{ $t('orders.detail.orderNumber') }}</p>
            <h1 class="truncate font-mono text-lg font-semibold text-ink-900">
              {{ order.number || `#${order.id}` }}
            </h1>
          </div>

          <OrderStatusPill :status="order.status" class="ms-auto" />

          <p v-if="order.createdAt" class="w-full text-xs text-ink-500">
            {{ $t('orders.placedOn', { date: formatDate(order.createdAt, true) }) }}
          </p>
        </header>

        <div class="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <!-- ======= ITEMS ======= -->
          <div class="rounded-xl border border-ink-100 bg-snow-50 shadow-sm">
            <h2 class="border-b border-ink-100 px-5 py-3 text-sm font-semibold text-ink-900">
              {{ $t('orders.detail.itemsTitle') }}
              <span class="font-normal text-ink-400">({{ order.itemsCount ?? lines.length }})</span>
            </h2>

            <ul class="divide-y divide-ink-100">
              <li v-for="line in lines" :key="line.id" class="flex items-start gap-4 px-5 py-4">
                <!-- Photo: click to enlarge (only when a snapshot exists). -->
                <button
                  v-if="line.image"
                  type="button"
                  class="group relative rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
                  :aria-label="$t('orders.detail.zoom')"
                  @click="openZoom(line)"
                >
                  <OrderItemThumb :src="line.image" :alt="lineName(line)" size="lg" />
                  <span
                    class="absolute inset-0 flex items-center justify-center rounded-lg bg-ink-900/0 text-white opacity-0 transition duration-200 group-hover:bg-ink-900/40 group-hover:opacity-100 group-focus-visible:bg-ink-900/40 group-focus-visible:opacity-100"
                  >
                    <i class="pi pi-search-plus text-sm" aria-hidden="true"></i>
                  </span>
                </button>
                <OrderItemThumb v-else :src="''" :alt="lineName(line)" size="lg" />

                <div class="min-w-0 flex-1">
                  <!-- Link to the product only while it still exists in the catalog. -->
                  <component
                    :is="line.product?.slug ? 'router-link' : 'p'"
                    v-bind="line.product?.slug ? { to: `/product/${line.product.slug}` } : {}"
                    class="line-clamp-2 font-medium text-ink-800"
                    :class="line.product?.slug ? 'transition duration-200 hover:text-primary-700' : ''"
                  >
                    {{ lineName(line) }}
                  </component>

                  <p class="mt-1 text-xs text-ink-500">
                    <span v-if="lineVariant(line)">{{ lineVariant(line) }}</span>
                    <span v-if="line.sku" class="ms-1.5 font-mono">· {{ line.sku }}</span>
                  </p>

                  <p class="mt-2 text-xs text-ink-500">
                    {{ $t('orders.detail.quantity', { count: line.quantity }) }}
                    <span v-if="line.unitPrice" class="ms-2">· {{ money(line.unitPrice) }}</span>
                  </p>
                </div>

                <span class="shrink-0 text-end text-sm font-semibold text-ink-900">
                  {{ money(line.lineTotal) }}
                </span>
              </li>
            </ul>
          </div>

          <!-- ======= SUMMARY + TIMELINE ======= -->
          <aside class="space-y-4">
            <!-- Totals come straight from the server; never re-added here. -->
            <div class="rounded-xl border border-ink-100 bg-snow-50 p-5 shadow-sm">
              <h2 class="text-sm font-semibold text-ink-900">{{ $t('orders.detail.summaryTitle') }}</h2>

              <dl class="mt-3 space-y-2 text-sm">
                <div class="flex items-center justify-between gap-3">
                  <dt class="text-ink-500">{{ $t('orders.detail.subtotal') }}</dt>
                  <dd class="font-medium text-ink-800">{{ money(order.subtotal) }}</dd>
                </div>
                <div class="flex items-center justify-between gap-3">
                  <dt class="min-w-0 text-ink-500">
                    {{ $t('orders.detail.shipping') }}
                    <span v-if="order.shippingLabel" class="block truncate text-xs text-ink-400">
                      {{ order.shippingLabel }}
                    </span>
                  </dt>
                  <dd class="font-medium text-ink-800">{{ money(order.shippingAmount) }}</dd>
                </div>
                <div v-if="Number(order.discountAmount) > 0" class="flex items-center justify-between gap-3">
                  <dt class="text-ink-500">{{ $t('orders.detail.discount') }}</dt>
                  <dd class="font-medium text-emerald-700">- {{ money(order.discountAmount) }}</dd>
                </div>
              </dl>

              <div class="mt-3 flex items-center justify-between gap-3 border-t border-ink-100 pt-3">
                <span class="text-sm font-semibold text-ink-900">{{ $t('orders.total') }}</span>
                <span class="text-base font-bold text-ink-900">{{ money(order.totalAmount) }}</span>
              </div>

              <p v-if="order.updatedAt" class="mt-3 text-[11px] text-ink-400">
                {{ $t('orders.detail.lastUpdate', { date: formatDate(order.updatedAt, true) }) }}
              </p>
            </div>

            <!-- ======= PROGRESS =======
                 Four steps driven by `order.status`; a push over Reverb moves the
                 marker without a reload. Cancelled is a side branch, not a step. -->
            <div class="rounded-xl border border-ink-100 bg-snow-50 p-5 shadow-sm">
              <h2 class="text-sm font-semibold text-ink-900">{{ $t('orders.detail.timelineTitle') }}</h2>

              <!-- Cancelled: plain notice, the flow no longer applies. -->
              <p
                v-if="cancelled"
                class="mt-3 rounded-md bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 ring-1 ring-inset ring-rose-200"
              >
                {{ $t('orders.detail.cancelled') }}
              </p>

              <ol v-else class="mt-3 space-y-0">
                <li v-for="(status, index) in FLOW" :key="status" class="relative flex gap-3 pb-5 last:pb-0">
                  <!-- Connector between the dots (hidden after the last step). -->
                  <span
                    v-if="index < FLOW.length - 1"
                    class="absolute start-[9px] top-5 h-full w-px"
                    :class="stepState(index) === 'done' ? 'bg-primary-300' : 'bg-ink-200'"
                    aria-hidden="true"
                  ></span>

                  <span
                    class="relative z-10 mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ring-1 ring-inset"
                    :class="{
                      'bg-primary-600 text-white ring-primary-600': stepState(index) === 'done',
                      'bg-snow-50 text-primary-700 ring-primary-500': stepState(index) === 'current',
                      'bg-snow-50 text-ink-300 ring-ink-200': stepState(index) === 'idle',
                    }"
                    aria-hidden="true"
                  >
                    <i v-if="stepState(index) === 'done'" class="pi pi-check text-[10px]"></i>
                    <span v-else class="h-1.5 w-1.5 rounded-full bg-current"></span>
                  </span>

                  <span
                    class="text-sm"
                    :class="stepState(index) === 'idle' ? 'text-ink-400' : 'font-semibold text-ink-800'"
                  >
                    {{ statusLabel(status) }}
                  </span>
                </li>
              </ol>
            </div>
          </aside>
        </div>
      </template>
    </section>

    <!-- ======= PHOTO OVERLAY =======
         Teleported so it sits above the navbar/footer regardless of the page
         stacking context. Mid-size rendition (≈720px), not the original. -->
    <Teleport to="body">
      <div
        v-if="zoomed"
        class="fixed inset-0 z-[70] flex items-center justify-center bg-ink-950/80 p-4"
        role="dialog"
        aria-modal="true"
        :aria-label="zoomed.alt"
        @click.self="closeZoom"
      >
        <button
          type="button"
          class="absolute end-4 top-4 rounded-full bg-snow-50/10 p-2 text-white transition duration-200 hover:bg-snow-50/20 active:scale-90"
          :aria-label="$t('orders.detail.closeZoom')"
          @click="closeZoom"
        >
          <i class="pi pi-times" aria-hidden="true"></i>
        </button>

        <figure class="flex max-h-full w-full max-w-md flex-col items-center gap-3">
          <img
            :src="zoomSrc"
            :alt="zoomed.alt"
            class="max-h-[80vh] w-auto rounded-lg object-contain shadow-2xl"
            decoding="async"
          />
          <figcaption class="text-center text-xs text-snow-200">{{ zoomed.alt }}</figcaption>
        </figure>
      </div>
    </Teleport>
  </main>
</template>
