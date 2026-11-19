<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../stores/auth';
import { useCartStore } from '../stores/cart';
import { useShippingStore } from '../stores/shipping';
import { useToastStore } from '../stores/toast';
import { useMoney } from '../utils/money';
import { placeOrder } from '../api/orders';
import CartLine from '../components/CartLine.vue';
import FormField from '../components/FormField.vue';
import ErrorState from '../components/ErrorState.vue';
import ShippingZoneSkeleton from '../components/skeletons/ShippingZoneSkeleton.vue';

// ======= CHECKOUT PAGE (route: /checkout — requires an account) =======
// GUEST CART vs. BUYING
//   * Anyone can browse and fill the cart (src/stores/cart.js persists it to
//     localStorage), and the drawer button always leads here.
//   * Buying needs a registered customer: the router guard sends a guest to
//     /login?redirect=/checkout, and LoginView brings them back to this page
//     with the cart untouched. POST /orders is `auth:sanctum`, so the backend
//     enforces the same rule — the frontend check is just the friendly path.
//
// DELIVERY (GET /shipping-zones -> stores/shipping.js)
//   * The shop's rate table is public: the page lists the active zones with
//     their fee and free-delivery threshold before the order is placed.
//   * Only the chosen `shipping_zone_id` is sent. The backend re-reads the
//     active zone inside the transaction, applies `free_over` and snapshots the
//     fee + localized label on the order — the client never sends an amount.
//
// ORDER FLOW (src/api/orders.js -> POST /orders)
//   * `items` + `shipping_zone_id` are all that matter: prices, the shipping
//     charge and the total are computed server-side, inside one transaction.
//   * 201 -> confirmation screen built from the response: order `number`,
//            `subtotal` / `shippingAmount` / `discountAmount` / `totalAmount`
//            and frozen line snapshots (`productName`, `variantLabel`, `sku`).
//   * 409 -> a line sold out between adding and buying; nothing is charged and
//            the shopper is asked to adjust the cart (translated headline +
//            the backend's detail line).
//   * 422 on `shipping_zone_id` -> the zone was retired while the page was
//            open; the list is refreshed and the shopper picks again.
//   * 401 -> the token was revoked; the axios interceptor clears the session
//            and redirects to /login (the guard then returns here).
const { t, locale } = useI18n();
const { money } = useMoney();
const router = useRouter();
const auth = useAuthStore();
const cart = useCartStore();
const shipping = useShippingStore();
const toast = useToastStore();

// ======= DELIVERY DETAILS =======
// Prefilled with the signed-in account; the shopper can correct the name.
// TODO(api): `orders` still has no recipient/phone/address/city columns, so the
// API drops these keys (see src/api/orders.js). The fields stay because a
// checkout must collect a delivery address — they become persisted the day the
// migration lands.
const contact = reactive({
  name: auth.userName,
  phone: '',
  address: '',
  city: '',
});
const touched = reactive({ name: false, phone: false, address: false, city: false });

const isPhone = (value) => /^\+?[\d\s()-]{7,20}$/.test(value.trim());

// ======= DELIVERY ZONE =======
// `selectedZoneId` stays null until the shopper picks one: preselecting a zone
// would guess the delivery price. The id is the only shipping value sent.
const selectedZoneId = ref(null);
const zoneTouched = ref(false);

const selectedZone = computed(() => shipping.zones.find((zone) => zone.id === selectedZoneId.value) || null);

const zoneError = computed(() => {
  if (!zoneTouched.value || shipping.loading || !shipping.hasData) return '';
  return selectedZone.value ? '' : t('checkout.zoneRequired');
});

// Fee preview for a zone at the current goods subtotal (server re-prices).
const zoneFee = (zone) => shipping.feeFor(zone, cart.total);
const zoneIsFree = (zone) => zoneFee(zone) === 0;
const feeLabel = (zone) => (zoneIsFree(zone) ? t('checkout.free') : money(zoneFee(zone)));
// "Free delivery over 1500.00 L.E" — only while the threshold is not reached.
const freeOverLabel = (zone) =>
  zone.freeOver !== null && !zoneIsFree(zone) ? t('checkout.freeOver', { amount: money(zone.freeOver) }) : '';

const shippingFee = computed(() => shipping.feeFor(selectedZone.value, cart.total));
// Preview only: POST /orders returns the authoritative subtotal/shipping/total.
const totalPreview = computed(() => cart.total + (shippingFee.value ?? 0));

const jsErrors = computed(() => {
  const errors = { name: '', phone: '', address: '', city: '' };

  if (!contact.name.trim()) errors.name = t('checkout.nameRequired');
  else if (contact.name.trim().length < 2) errors.name = t('checkout.nameMin');

  if (!contact.phone.trim()) errors.phone = t('checkout.phoneRequired');
  else if (!isPhone(contact.phone)) errors.phone = t('checkout.phoneInvalid');

  if (!contact.address.trim()) errors.address = t('checkout.addressRequired');
  else if (contact.address.trim().length < 5) errors.address = t('checkout.addressMin');

  if (!contact.city.trim()) errors.city = t('checkout.cityRequired');

  return errors;
});

const hasErrors = computed(() => Object.values(jsErrors.value).some(Boolean) || !selectedZone.value);
// Live JS rules while typing; shown once the field has been touched.
const errorFor = (field) => (touched[field] ? jsErrors.value[field] : '');

// ======= SUBMIT STATE =======
const submitting = ref(false);
// Message for 422 / offline / 5xx (one alert above the button).
const formError = ref('');
// Message for 409 (stock conflict) — a different, actionable tone.
const conflict = ref('');
// The 201 payload: the page swaps to the confirmation screen when set.
const placed = ref(null);

const submitDisabled = computed(
  () => submitting.value || cart.hasUnavailable || shipping.loading || !shipping.hasData,
);

const statusKeys = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'];
const statusLabel = (status) => (statusKeys.includes(status) ? t(`checkout.status.${status}`) : status || '');

const placedOn = computed(() => {
  if (!placed.value?.createdAt) return '';
  const date = new Date(placed.value.createdAt);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(date);
});

// ======= CONFIRMATION SNAPSHOTS =======
// The response carries both the localized catalog title (`product.title`) and
// the immutable English snapshot stored on the line (`productName`), so an
// order still renders after the product row is gone.
const orderNumber = computed(() => placed.value?.number || (placed.value?.id ? `#${placed.value.id}` : ''));
const orderDiscount = computed(() => Number(placed.value?.discountAmount || 0));
const orderShipping = computed(() => Number(placed.value?.shippingAmount || 0));
const lineName = (line) => line.product?.title || line.productName || line.product?.name || '';
const lineVariant = (line) => {
  // Prefer the localized variant when the catalog rows still exist; fall back
  // to the frozen `variantLabel` snapshot when they were deleted/renamed.
  const localized = [line.variant?.color, line.variant?.size].filter(Boolean).join(' / ');
  return localized || line.variantLabel || '';
};

// The first backend validation message, when it is not tied to a form field
// we render here (the API reports `items.*` keys).
const backendDetail = (error) =>
  Object.values(error?.errors || {})
    .flat()
    .find(Boolean) || '';

onMounted(() => shipping.load());

// Zone names are localized by `?lang=`: reload them when the language switches.
// The chosen id is kept — ids do not change between locales.
watch(locale, () => shipping.load({ force: true }));

const submit = async () => {
  Object.keys(touched).forEach((field) => {
    touched[field] = true;
  });
  zoneTouched.value = true;
  formError.value = '';
  conflict.value = '';

  // Defence in depth: the guard normally handles this, but the session could
  // have expired while the page was open (another tab, revoked token).
  if (!auth.isAuthenticated) {
    router.push({ name: 'login', query: { redirect: '/checkout' } });
    return;
  }
  if (cart.isEmpty) return;
  if (cart.hasUnavailable) {
    toast.error(t('checkout.unavailableItems'));
    return;
  }
  // Delivery is required by the API: never post without a loaded, chosen zone.
  if (shipping.loading || !shipping.hasData) {
    formError.value = t('checkout.zoneUnavailable');
    return;
  }
  if (!selectedZone.value) {
    toast.error(t('checkout.zoneRequired'));
    return;
  }
  if (hasErrors.value) {
    toast.error(t('checkout.fixFields'));
    return;
  }

  submitting.value = true;
  try {
    const order = await placeOrder({
      items: cart.items.map((line) => ({ product_variant_id: line.variantId, quantity: line.qty })),
      shipping_zone_id: selectedZoneId.value,
      // Delivery block (ignored by the API for now — see the TODO above).
      shipping: {
        name: contact.name.trim(),
        phone: contact.phone.trim(),
        address: contact.address.trim(),
        city: contact.city.trim(),
      },
    });

    placed.value = order;
    // The order is placed: the cart has served its purpose. Clearing it also
    // stops a refresh from offering the same items for a second order.
    cart.clear();
    toast.success(t('checkout.successToast', { number: order.number || `#${order.id}` }));
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (error) {
    if (error?.status === 409) {
      // Stock/availability changed during checkout: the transaction rolled back,
      // so nothing was ordered and no money moved.
      conflict.value = error.message || t('checkout.stockConflict');
    } else if (error?.status === 422 && error.errors?.shipping_zone_id) {
      // The zone was deactivated between loading and submitting: re-fetch the
      // rate table and make the shopper choose again.
      formError.value = error.message || backendDetail(error) || t('checkout.zoneUnavailable');
      selectedZoneId.value = null;
      shipping.retry();
    } else if (error?.status !== 401) {
      // 401 is handled globally (session cleared + redirect to /login).
      formError.value = backendDetail(error) || error?.message || t('errors.generic');
    }
  } finally {
    submitting.value = false;
  }
};

// Sign out without leaving the flow: the guest cart stays, and signing in as
// the right customer returns to this page.
const switchAccount = async () => {
  await auth.logout();
  router.push({ name: 'login', query: { redirect: '/checkout' } });
};
</script>

<template>
  <!-- ======= CHECKOUT =======
       Two states share this page: the form (left) + sticky summary (right), and
       a confirmation screen after a successful POST /orders. Empty cart and a
       lost session get their own blocks instead of a blank form.
       Order data comes from POST /orders; delivery options from
       GET /shipping-zones (stores/shipping.js).
       Edit the labels in src/i18n/locales/{en,ar}.js under `checkout.*`. -->
  <main class="bg-snow-100 pb-16">
    <div class="mx-auto max-w-6xl px-4 pt-8 sm:px-6 lg:px-8">
      <!-- ======= PAGE HEADER ======= -->
      <div data-aos="fade-up">
        <RouterLink
          to="/shop"
          class="inline-flex items-center gap-1.5 text-sm font-medium text-ink-500 transition duration-200 hover:text-primary-600"
        >
          <i class="pi pi-arrow-left text-xs rtl:rotate-180" aria-hidden="true"></i>
          {{ $t('checkout.backToShop') }}
        </RouterLink>
        <h1 class="mt-3 text-3xl font-bold text-ink-900">{{ $t('checkout.title') }}</h1>
        <p class="mt-1.5 text-sm text-ink-500">{{ $t('checkout.subtitle') }}</p>
      </div>

      <!-- ======= CONFIRMATION (201) =======
           Every value here comes from the API response — order number, the
           money breakdown and the frozen line snapshots — never from the cart,
           so the receipt cannot show a price the backend did not take. -->
      <section v-if="placed" class="mt-8" role="status">
        <div class="rounded-2xl border border-emerald-200 bg-white p-6 sm:p-8">
          <div class="flex items-start gap-4">
            <span
              class="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-600"
            >
              <i class="pi pi-check text-xl" aria-hidden="true"></i>
            </span>
            <div>
              <h2 class="text-2xl font-bold text-ink-900">{{ $t('checkout.successTitle') }}</h2>
              <p class="mt-1 text-sm text-ink-500">
                {{ $t('checkout.successHint', { email: auth.user?.email || '' }) }}
              </p>
            </div>
          </div>

          <!-- ======= ORDER HEADER: number / status / total ======= -->
          <dl class="mt-6 grid gap-4 rounded-xl bg-snow-100 p-4 sm:grid-cols-3">
            <div>
              <dt class="text-xs font-medium uppercase tracking-wide text-ink-400">
                {{ $t('checkout.orderNumber') }}
              </dt>
              <dd class="mt-1 text-sm font-semibold text-ink-900">{{ orderNumber }}</dd>
            </div>
            <div>
              <dt class="text-xs font-medium uppercase tracking-wide text-ink-400">
                {{ $t('checkout.orderStatus') }}
              </dt>
              <dd class="mt-1 text-sm font-semibold text-primary-600">
                {{ statusLabel(placed.status) }}
              </dd>
            </div>
            <div>
              <dt class="text-xs font-medium uppercase tracking-wide text-ink-400">
                {{ $t('checkout.total') }}
              </dt>
              <dd class="mt-1 text-sm font-bold text-ink-900">{{ money(placed.totalAmount) }}</dd>
            </div>
          </dl>

          <!-- ======= MONEY BREAKDOWN (server) ======= -->
          <dl class="mt-6 space-y-2 rounded-xl border border-ink-100 p-4 text-sm">
            <div class="flex items-center justify-between">
              <dt class="text-ink-500">{{ $t('checkout.subtotal') }}</dt>
              <dd class="font-semibold text-ink-900">{{ money(placed.subtotal) }}</dd>
            </div>
            <div class="flex items-center justify-between">
              <dt class="text-ink-500">
                {{ $t('checkout.shipping') }}
                <span v-if="placed.shippingLabel" class="text-ink-400">· {{ placed.shippingLabel }}</span>
              </dt>
              <dd class="font-semibold" :class="orderShipping === 0 ? 'text-emerald-600' : 'text-ink-900'">
                {{ orderShipping === 0 ? $t('checkout.free') : money(placed.shippingAmount) }}
              </dd>
            </div>
            <div v-if="orderDiscount > 0" class="flex items-center justify-between">
              <dt class="text-ink-500">{{ $t('checkout.discount') }}</dt>
              <dd class="font-semibold text-emerald-600">−{{ money(placed.discountAmount) }}</dd>
            </div>
            <div class="flex items-center justify-between border-t border-ink-100 pt-2 text-base">
              <dt class="font-medium text-ink-700">{{ $t('checkout.total') }}</dt>
              <dd class="text-xl font-bold text-ink-900">{{ money(placed.totalAmount) }}</dd>
            </div>
          </dl>

          <!-- ======= CONFIRMED LINES (frozen snapshots from the server) ======= -->
          <ul v-if="placed.items?.length" class="mt-6 divide-y divide-ink-100">
            <li
              v-for="line in placed.items"
              :key="line.id"
              class="flex items-center justify-between gap-3 py-3 text-sm"
            >
              <div class="min-w-0">
                <p class="truncate font-medium text-ink-900">{{ lineName(line) }}</p>
                <p class="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-ink-500">
                  <span v-if="lineVariant(line)">{{ lineVariant(line) }}</span>
                  <span v-if="line.sku" class="text-ink-400">· {{ $t('checkout.sku') }}: {{ line.sku }}</span>
                  <span>· ×{{ line.quantity }}</span>
                </p>
              </div>
              <span class="shrink-0 font-semibold text-ink-900">{{ money(line.lineTotal) }}</span>
            </li>
          </ul>

          <!-- ======= DELIVERY SNAPSHOT =======
               `shippingLabel` is the zone name frozen at checkout, so the
               receipt keeps the name even if the rate row is renamed later. -->
          <div class="mt-6 rounded-xl border border-ink-100 p-4">
            <p class="text-xs font-medium uppercase tracking-wide text-ink-400">
              {{ $t('checkout.deliveryTo') }}
            </p>
            <p v-if="placed.shippingLabel" class="mt-1 text-sm font-semibold text-ink-900">
              {{ placed.shippingLabel }}
            </p>
            <p class="text-sm font-semibold text-ink-900">{{ contact.name }}</p>
            <p class="text-sm text-ink-500">{{ contact.phone }}</p>
            <p class="text-sm text-ink-500">{{ contact.address }}, {{ contact.city }}</p>
            <p v-if="placedOn" class="mt-1 text-xs text-ink-400">
              {{ $t('checkout.placedOn', { date: placedOn }) }}
            </p>
          </div>

          <div class="mt-6 flex flex-wrap gap-3">
            <RouterLink
              to="/shop"
              class="inline-flex items-center gap-2 rounded-lg bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition duration-200 hover:bg-primary-700 active:scale-90"
            >
              <i class="pi pi-shopping-bag" aria-hidden="true"></i>
              {{ $t('checkout.backToShop') }}
            </RouterLink>
            <RouterLink
              to="/"
              class="inline-flex items-center gap-2 rounded-lg bg-ink-100 px-5 py-2.5 text-sm font-semibold text-ink-700 transition duration-200 hover:bg-ink-200 active:scale-90"
            >
              <i class="pi pi-home" aria-hidden="true"></i>
              {{ $t('nav.home') }}
            </RouterLink>
          </div>
        </div>
      </section>

      <!-- ======= SESSION LOST (logout in another tab / revoked token) ======= -->
      <section
        v-else-if="!auth.isAuthenticated"
        class="mx-auto mt-10 max-w-lg rounded-2xl bg-white p-8 text-center shadow-sm"
      >
        <i class="pi pi-lock text-3xl text-primary-500" aria-hidden="true"></i>
        <h2 class="mt-3 text-xl font-bold text-ink-900">{{ $t('checkout.signInTitle') }}</h2>
        <p class="mt-1.5 text-sm text-ink-500">{{ $t('checkout.signInHint') }}</p>
        <RouterLink
          :to="{ name: 'login', query: { redirect: '/checkout' } }"
          class="mt-5 inline-flex items-center gap-2 rounded-lg bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition duration-200 hover:bg-primary-700 active:scale-90"
        >
          <i class="pi pi-sign-in" aria-hidden="true"></i>
          {{ $t('checkout.signInCta') }}
        </RouterLink>
      </section>

      <!-- ======= EMPTY CART ======= -->
      <section
        v-else-if="cart.isEmpty"
        class="mx-auto mt-10 max-w-lg rounded-2xl bg-white p-8 text-center shadow-sm"
      >
        <i class="pi pi-shopping-cart text-3xl text-ink-300" aria-hidden="true"></i>
        <h2 class="mt-3 text-xl font-bold text-ink-900">{{ $t('checkout.emptyTitle') }}</h2>
        <p class="mt-1.5 text-sm text-ink-500">{{ $t('checkout.emptyHint') }}</p>
        <RouterLink
          to="/shop"
          class="mt-5 inline-flex items-center gap-2 rounded-lg bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition duration-200 hover:bg-primary-700 active:scale-90"
        >
          <i class="pi pi-shopping-bag" aria-hidden="true"></i>
          {{ $t('checkout.emptyCta') }}
        </RouterLink>
      </section>

      <!-- ======= FORM + SUMMARY ======= -->
      <div v-else class="mt-8 grid gap-6 lg:grid-cols-[1.6fr_1fr] lg:items-start">
        <form id="checkout-form" class="space-y-6" novalidate @submit.prevent="submit">
          <!-- ======= ITEMS (editable: qty + remove) ======= -->
          <section class="rounded-2xl bg-white p-5 shadow-sm sm:p-6">
            <div class="flex items-center justify-between">
              <h2 class="text-lg font-bold text-ink-900">{{ $t('checkout.yourItems') }}</h2>
              <span class="text-sm text-ink-400">{{ $t('checkout.itemsCount', { count: cart.count }) }}</span>
            </div>
            <ul class="mt-2 divide-y divide-ink-100">
              <CartLine v-for="item in cart.items" :key="item.variantId" :item="item" dense />
            </ul>
            <p
              v-if="cart.hasUnavailable"
              class="mt-3 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm font-medium text-rose-700"
              role="alert"
            >
              <i class="pi pi-exclamation-triangle mt-0.5" aria-hidden="true"></i>
              <span>{{ $t('checkout.unavailableItems') }}</span>
            </p>
          </section>

          <!-- ======= CONTACT (from the signed-in account) ======= -->
          <section class="rounded-2xl bg-white p-5 shadow-sm sm:p-6">
            <div class="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 class="text-lg font-bold text-ink-900">{{ $t('checkout.contactTitle') }}</h2>
                <p class="mt-0.5 text-sm text-ink-500">
                  {{ $t('checkout.contactHint', { email: auth.user?.email || '' }) }}
                </p>
              </div>
              <button
                type="button"
                class="shrink-0 text-sm font-semibold text-primary-600 transition duration-200 hover:text-primary-700 active:scale-90"
                @click="switchAccount"
              >
                {{ $t('checkout.notYou') }} {{ $t('checkout.signOut') }}
              </button>
            </div>

            <div class="mt-4 grid gap-4 sm:grid-cols-2">
              <FormField
                id="checkout-name"
                v-model="contact.name"
                :label="$t('checkout.name')"
                icon="user"
                autocomplete="name"
                :error="errorFor('name')"
                @blur="touched.name = true"
              />
              <FormField
                id="checkout-phone"
                v-model="contact.phone"
                :label="$t('checkout.phone')"
                icon="phone"
                type="tel"
                autocomplete="tel"
                :placeholder="$t('checkout.phonePlaceholder')"
                :error="errorFor('phone')"
                @blur="touched.phone = true"
              />
            </div>
          </section>

          <!-- ======= DELIVERY ZONE (GET /shipping-zones) =======
               Three states: shimmer skeleton while loading, retryable error
               block when the API is unreachable, radio list when loaded.
               The fee is a preview; the server applies free_over again. -->
          <section class="rounded-2xl bg-white p-5 shadow-sm sm:p-6">
            <h2 class="text-lg font-bold text-ink-900">{{ $t('checkout.deliveryTitle') }}</h2>
            <p class="mt-0.5 text-sm text-ink-500">{{ $t('checkout.deliveryHint') }}</p>

            <ShippingZoneSkeleton v-if="shipping.loading" class="mt-4" />

            <ErrorState
              v-else-if="shipping.error"
              :message="shipping.error.message"
              :offline="shipping.isUnavailable"
              :auto-retry="shipping.isUnavailable ? 15 : 0"
              compact
              @retry="shipping.retry()"
            />

            <div v-else-if="!shipping.hasData" class="mt-4 rounded-xl border border-ink-100 p-4">
              <p class="text-sm text-ink-500">{{ $t('checkout.noZones') }}</p>
              <button
                type="button"
                class="mt-3 inline-flex items-center gap-2 rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition duration-200 hover:bg-primary-700 active:scale-90"
                @click="shipping.retry()"
              >
                <i class="pi pi-refresh" aria-hidden="true"></i>
                {{ $t('common.retry') }}
              </button>
            </div>

            <fieldset v-else class="mt-4 space-y-2.5">
              <legend class="sr-only">{{ $t('checkout.deliveryTitle') }}</legend>
              <label
                v-for="zone in shipping.zones"
                :key="zone.id"
                class="flex cursor-pointer items-center gap-3 rounded-xl border p-3.5 transition duration-200"
                :class="
                  selectedZoneId === zone.id
                    ? 'border-primary-500 bg-primary-50/60 ring-1 ring-primary-200'
                    : 'border-ink-100 hover:border-primary-200'
                "
              >
                <input
                  v-model="selectedZoneId"
                  type="radio"
                  name="shipping_zone"
                  :value="zone.id"
                  class="h-4 w-4 shrink-0 accent-primary-600"
                  @change="zoneTouched = true"
                />
                <span class="flex-1">
                  <span class="block text-sm font-semibold text-ink-900">{{ zone.name }}</span>
                  <span v-if="freeOverLabel(zone)" class="mt-0.5 block text-xs text-ink-400">
                    {{ freeOverLabel(zone) }}
                  </span>
                </span>
                <span
                  class="shrink-0 text-sm font-semibold"
                  :class="zoneIsFree(zone) ? 'text-emerald-600' : 'text-ink-900'"
                >
                  {{ feeLabel(zone) }}
                </span>
              </label>
            </fieldset>

            <p v-if="zoneError" class="mt-2 text-sm font-medium text-rose-600" role="alert">
              {{ zoneError }}
            </p>
          </section>

          <!-- ======= DELIVERY ADDRESS ======= -->
          <section class="rounded-2xl bg-white p-5 shadow-sm sm:p-6">
            <h2 class="text-lg font-bold text-ink-900">{{ $t('checkout.addressTitle') }}</h2>
            <div class="mt-4 grid gap-4 sm:grid-cols-2">
              <div class="sm:col-span-2">
                <FormField
                  id="checkout-address"
                  v-model="contact.address"
                  :label="$t('checkout.address')"
                  icon="map-marker"
                  autocomplete="street-address"
                  :placeholder="$t('checkout.addressPlaceholder')"
                  :error="errorFor('address')"
                  @blur="touched.address = true"
                />
              </div>
              <FormField
                id="checkout-city"
                v-model="contact.city"
                :label="$t('checkout.city')"
                icon="building"
                autocomplete="address-level2"
                :placeholder="$t('checkout.cityPlaceholder')"
                :error="errorFor('city')"
                @blur="touched.city = true"
              />
            </div>
          </section>

          <!-- ======= PAYMENT (the API has no payment gateway yet) ======= -->
          <section class="rounded-2xl bg-white p-5 shadow-sm sm:p-6">
            <h2 class="text-lg font-bold text-ink-900">{{ $t('checkout.paymentTitle') }}</h2>
            <div class="mt-3 flex items-start gap-3 rounded-xl border border-primary-200 bg-primary-50/60 p-4">
              <i class="pi pi-wallet mt-0.5 text-primary-600" aria-hidden="true"></i>
              <div>
                <p class="text-sm font-semibold text-ink-900">{{ $t('checkout.cashOnDelivery') }}</p>
                <p class="mt-0.5 text-sm text-ink-500">{{ $t('checkout.paymentHint') }}</p>
              </div>
            </div>
          </section>
        </form>

        <!-- ======= SUMMARY (sticky on desktop) =======
             Subtotal comes from the cart, delivery from the chosen zone, total
             is a preview computed in the same way the server does. -->
        <aside class="space-y-4 lg:sticky lg:top-24">
          <section class="rounded-2xl bg-white p-5 shadow-sm sm:p-6">
            <h2 class="text-lg font-bold text-ink-900">{{ $t('checkout.summaryTitle') }}</h2>

            <dl class="mt-4 space-y-2.5 text-sm">
              <div class="flex items-center justify-between">
                <dt class="text-ink-500">{{ $t('checkout.subtotal') }}</dt>
                <dd class="font-semibold text-ink-900">{{ money(cart.total) }}</dd>
              </div>
              <div class="flex items-center justify-between">
                <dt class="text-ink-500">
                  {{ $t('checkout.shipping') }}
                  <span v-if="selectedZone" class="text-ink-400">· {{ selectedZone.name }}</span>
                </dt>
                <dd v-if="shippingFee === null" class="font-medium text-ink-400">
                  {{ $t('checkout.chooseZone') }}
                </dd>
                <dd v-else class="font-semibold" :class="shippingFee === 0 ? 'text-emerald-600' : 'text-ink-900'">
                  {{ shippingFee === 0 ? $t('checkout.free') : money(shippingFee) }}
                </dd>
              </div>
              <div class="flex items-center justify-between border-t border-ink-100 pt-3 text-base">
                <dt class="font-medium text-ink-700">{{ $t('checkout.total') }}</dt>
                <dd class="text-xl font-bold text-ink-900">{{ money(totalPreview) }}</dd>
              </div>
            </dl>

            <p class="mt-2 text-xs text-ink-400">{{ $t('checkout.summaryNote') }}</p>

            <!-- ======= 409 STOCK CONFLICT =======
                 The backend's detail line names the variant and the units left. -->
            <div
              v-if="conflict"
              role="alert"
              class="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800"
            >
              <p class="font-semibold">{{ $t('checkout.stockConflict') }}</p>
              <p class="mt-1">{{ conflict }}</p>
              <p class="mt-1 text-xs">{{ $t('checkout.stockConflictHint') }}</p>
            </div>

            <!-- ======= 422 / OFFLINE / SERVER ======= -->
            <p
              v-if="formError"
              role="alert"
              class="mt-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm font-medium text-rose-700"
            >
              <i class="pi pi-exclamation-triangle mt-0.5" aria-hidden="true"></i>
              <span>{{ formError }}</span>
            </p>

            <button
              type="submit"
              form="checkout-form"
              :disabled="submitDisabled"
              class="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-primary-600 py-3 text-base font-semibold text-white shadow-sm transition duration-200 hover:bg-primary-700 active:scale-90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <i class="pi" :class="submitting ? 'pi-spinner pi-spin' : 'pi-check'" aria-hidden="true"></i>
              {{ submitting ? $t('checkout.placingOrder') : $t('checkout.placeOrder') }}
            </button>

            <p class="mt-3 flex items-center justify-center gap-1.5 text-xs text-ink-400">
              <i class="pi pi-lock" aria-hidden="true"></i>
              {{ $t('checkout.secureNote') }}
            </p>
          </section>
        </aside>
      </div>
    </div>
  </main>
</template>
