<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { useCartStore } from '../stores/cart';
import { useToastStore } from '../stores/toast';
import { useLocaleStore } from '../stores/locale';
import { useCatalogStore } from '../stores/catalog';
import { useAuthStore } from '../stores/auth';
import { categoryEyebrow } from '../data/site';
import { useMoney } from '../utils/money';
import LocaleSwitcher from './LocaleSwitcher.vue';
import SkeletonBlock from './skeletons/SkeletonBlock.vue';

const { t } = useI18n();
const isOpen = ref(false);
const isCartOpen = ref(false);
const route = useRoute();
const router = useRouter();
const cart = useCartStore();
const toast = useToastStore();
const localeStore = useLocaleStore();
const catalog = useCatalogStore();
const auth = useAuthStore();
// Currency label comes from the locale files (`currency.amount`).
const { money } = useMoney();

// ======= AUTH STATE (Login/Register ↔ signed in) =======
// Reads src/stores/auth.js, so the header updates the moment a submit succeeds
// on /login or /register. Logout hits POST /auth/logout (revokes this device's
// token) and clears the local session even if that call fails.
const handleLogout = async () => {
  await auth.logout();
  toast.info(t('nav.loggedOut'));
  isOpen.value = false;
  if (['/login', '/register'].includes(route.path)) router.push('/');
};

// ======= MOBILE MENU LINKS =======
// Static links for the hamburger menu on small screens. Category links are NOT
// listed here — they are added dynamically below (fetched from the backend).
// Labels are UI chrome -> translated via i18n (src/i18n/locales/*.js).
const mobileLinks = [
  { to: '/', labelKey: 'nav.home' },
  { to: '/shop', labelKey: 'nav.shop' },
  { to: '/about', labelKey: 'nav.about' },
];

// ======= DYNAMIC CATEGORY LINKS (hamburger menu) =======
// Categories come from the shared catalog store (GET /categories?lang=...).
// The menu needs categories ONLY, so this asks for that one endpoint instead of
// the whole catalog — the product list is left to the views that render it
// (Home/Shop/Category, and the product page's lazy related grid).
const categories = computed(() => catalog.categories);
const isCategoriesLoading = computed(() => catalog.categoriesLoading && !catalog.categories.length);

onMounted(() => catalog.loadCategories());

// Re-fetch when the locale changes. A language switch must refresh products too
// (titles/colors are localized by the API), so this one uses the full load.
watch(
  () => localeStore.locale,
  () => catalog.load({ force: true }),
);

// Close the mobile menu + cart panel on every route change.
watch(
  () => route.path,
  () => {
    isOpen.value = false;
    isCartOpen.value = false;
  },
);

// ======= EMPTY CART (two-step, no dialog component) =======
// First click asks for confirmation in place, the second one clears everything.
// The pending state resets when the drawer closes or a route changes.
const confirmClear = ref(false);

// Lock background scroll while the full-screen mobile cart is open (< md).
watch(isCartOpen, (open) => {
  document.body.style.overflow = open && window.innerWidth < 768 ? 'hidden' : '';
  // Leaving the drawer cancels a pending "empty cart" confirmation.
  if (!open) confirmClear.value = false;
});

const setQty = (item, delta) => {
  cart.setQty(item, item.qty + delta);
};

const emptyCart = () => {
  if (!confirmClear.value) {
    confirmClear.value = true;
    return;
  }
  cart.clear();
  confirmClear.value = false;
};

// The plus button is disabled at the stock cap, so it can't silently no-op.
const atStockCap = (item) => item.qty >= Math.max(Number(item.maxQty ?? item.qty), 1);

// Checkout is a must-do feature but cannot run while the shop is unreachable
// (server-side stock/price check). Keep the button, explain the outage.
const isShopUnavailable = computed(() => Boolean(catalog.error));

const checkout = () => {
  isCartOpen.value = false;
  if (isShopUnavailable.value) {
    toast.error(t('nav.checkoutUnavailable'));
    return;
  }
  // Persisted lines are re-validated on the product page; one that no longer
  // exists / is sold out must be removed before the order can be placed.
  if (cart.hasUnavailable) {
    toast.error(t('nav.resolveUnavailable'));
    return;
  }
  toast.info(t('nav.checkoutSoon'));
};
</script>

<template>
  <header class="sticky top-0 z-40 border-b border-ink-100 bg-white">
    <div class="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
      <div class="flex h-16 items-center justify-between">
        <div class="flex-1 md:flex md:items-center md:gap-12">
          <RouterLink to="/" class="flex items-center gap-2 text-primary-600">
            <span class="sr-only">{{ t('nav.home') }}</span>
            <svg
              class="h-8 w-8"
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <path
                d="M12 3 4 8l1 2 1-1v11h12V9l1 1 1-2-8-5Zm0 1.8 5.6 3.5-1.6 1.1c-1-.6-2.2-1-3.9-1s-3 .4-4 1.1L6.4 8.3 12 4.8ZM7.5 11.3c.8-.8 2.4-1.3 4.5-1.3s3.8.5 4.5 1.3V20h-9v-8.7ZM9 14h6v1.5H9V14Zm0 3h6v1.5H9V17Z"
                fill="currentColor"
              />
            </svg>
            <span class="text-lg font-bold text-ink-900">{{ t('brand') }}</span>
          </RouterLink>
        </div>

        <div class="md:flex md:items-center md:gap-12">
          <nav aria-label="Global" class="hidden md:block">
            <!-- ======= DESKTOP NAV LINKS =======
                 Edit the links/routes and their labels here. -->
            <ul class="flex items-center gap-6 text-sm">
              <li>
                <RouterLink
                  to="/"
                  class="text-ink-500 transition hover:text-ink-700"
                  active-class="text-primary-600 font-semibold"
                  exact-active-class="text-primary-600 font-semibold"
                >
                  {{ t('nav.home') }}
                </RouterLink>
              </li>
              <li>
                <RouterLink
                  to="/shop"
                  class="text-ink-500 transition hover:text-ink-700"
                  active-class="text-primary-600 font-semibold"
                >
                  {{ t('nav.shop') }}
                </RouterLink>
              </li>
              <li>
                <RouterLink
                  to="/about"
                  class="text-ink-500 transition hover:text-ink-700"
                  active-class="text-primary-600 font-semibold"
                >
                  {{ t('nav.about') }}
                </RouterLink>
              </li>
            </ul>
          </nav>

          <div class="relative flex items-center gap-3">
            <LocaleSwitcher />

            <!-- ======= CTA BUTTONS (Login / Register) =======
                 Signed out: /login + /register. Signed in: the customer's first
                 name + a logout button (POST /auth/logout). -->
            <div class="hidden items-center gap-2 sm:flex">
              <template v-if="auth.isAuthenticated">
                <span
                  class="inline-flex max-w-40 items-center gap-2 rounded-md bg-ink-100 px-3 py-2.5 text-sm font-medium text-ink-700"
                  :title="`${t('nav.signedInAs')} ${auth.userName}`"
                >
                  <i class="pi pi-user text-xs" aria-hidden="true"></i>
                  <span class="truncate">{{ auth.firstName }}</span>
                </span>
                <button
                  type="button"
                  :aria-label="t('nav.logout')"
                  class="inline-flex items-center gap-2 rounded-md bg-primary-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition duration-200 hover:bg-primary-700 active:scale-90"
                  @click="handleLogout"
                >
                  <i class="pi pi-sign-out text-xs" aria-hidden="true"></i>
                  <span class="hidden lg:inline">{{ t('nav.logout') }}</span>
                </button>
              </template>

              <template v-else>
                <RouterLink
                  to="/login"
                  class="inline-flex items-center gap-2 rounded-md bg-primary-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition duration-200 hover:bg-primary-700 active:scale-90"
                >
                  <i class="pi pi-sign-in" aria-hidden="true"></i>
                  {{ t('nav.login') }}
                </RouterLink>

                <RouterLink
                  to="/register"
                  class="inline-flex items-center gap-2 rounded-md bg-ink-100 px-4 py-2.5 text-sm font-medium text-primary-600 transition duration-200 hover:bg-ink-200 active:scale-90"
                >
                  <i class="pi pi-user-plus" aria-hidden="true"></i>
                  {{ t('nav.register') }}
                </RouterLink>
              </template>
            </div>

            <!-- ======= CART BUTTON + BADGE =======
                 Count comes from the cart store (marked up under badge). -->
            <button
              type="button"
              :aria-label="t('nav.openCart')"
              class="relative rounded-md bg-ink-100 px-3 py-2.5 text-ink-600 transition duration-200 hover:text-ink-700 active:scale-90"
              @click="isCartOpen = !isCartOpen"
            >
              <i class="pi pi-shopping-cart text-sm" aria-hidden="true"></i>
              <span
                v-if="cart.count"
                class="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-600 px-1 text-[11px] font-bold text-white"
              >
                {{ cart.count }}
              </span>
            </button>

            <button
              type="button"
              :aria-label="t('nav.toggleMenu')"
              :aria-expanded="isOpen"
              class="rounded-sm bg-ink-100 p-2.5 text-ink-600 transition duration-200 hover:text-ink-700 active:scale-90 md:hidden"
              @click="isOpen = !isOpen"
            >
              <i class="pi text-sm" :class="isOpen ? 'pi-times' : 'pi-bars'" aria-hidden="true"></i>
            </button>

            <!-- ======= CART SHEET / DROPDOWN =======
                 Small screens (< md): full-width + full-height sheet that slides
                 from under the navbar (fixed inset-x-0 top-16 bottom-0).
                 md and up: dropdown anchored to the cart button (w-96 keeps the
                 larger cart typography readable).
                 Uses a Vue transition (re-keyed block — never data-aos here). -->
            <transition name="cart-panel">
              <div
                v-if="isCartOpen"
                class="fixed inset-x-0 bottom-0 top-16 z-50 flex flex-col overflow-hidden bg-white shadow-xl md:absolute md:inset-auto md:right-0 md:top-[4.2rem] md:z-50 md:w-96 md:max-w-[calc(100vw-2rem)] md:rounded-2xl md:border md:border-ink-100"
              >
                <div class="flex items-center justify-between border-b border-ink-100 px-4 py-3.5">
                  <p class="text-lg font-bold text-ink-900">
                    {{ t('nav.yourCart') }}
                    <span v-if="cart.count" class="ml-1 text-ink-400">({{ cart.count }})</span>
                  </p>
                  <button
                    type="button"
                    :aria-label="t('nav.closeCart')"
                    class="rounded-md p-1 text-ink-400 transition duration-200 hover:text-ink-700 active:scale-90"
                    @click="isCartOpen = false"
                  >
                    <i class="pi pi-times text-base" aria-hidden="true"></i>
                  </button>
                </div>

                <ul
                  v-if="cart.items.length"
                  class="flex-1 min-h-0 overflow-y-auto divide-y divide-ink-100 md:max-h-80"
                >
                  <!-- ======= CART LINE =======
                       Cart lines are keyed by id+size (see src/stores/cart.js).
                       Add the chosen size badge to the line so size isn't lost. -->
                  <li v-for="item in cart.items" :key="item.variantId" class="flex gap-3.5 p-4">
                    <img :src="item.image" :alt="item.name" class="h-20 w-16 shrink-0 rounded-lg object-cover" />
                    <div class="flex-1 min-w-0">
                      <div class="flex items-start justify-between gap-2">
                        <p class="truncate text-base font-semibold text-ink-900">{{ item.name }}</p>
                        <button
                          type="button"
                          :aria-label="t('nav.removeItem')"
                          class="rounded-md p-0.5 text-ink-400 transition duration-200 hover:text-rose-500 active:scale-90"
                          @click="cart.remove(item)"
                        >
                          <i class="pi pi-times text-sm" aria-hidden="true"></i>
                        </button>
                      </div>
                      <p v-if="item.size" class="mt-1 flex items-center gap-1.5 text-sm font-medium text-ink-500">
                        <span>{{ t('nav.size') }}:</span>
                        <span class="font-semibold text-primary-600">{{ item.size }}</span>
                        <template v-if="item.color">
                          <span class="text-ink-300">·</span>
                          <span
                            v-if="item.colorHex"
                            class="h-3 w-3 rounded-full ring-1 ring-ink-200"
                            :style="{ backgroundColor: item.colorHex }"
                            aria-hidden="true"
                          ></span>
                          <span>{{ item.color }}</span>
                        </template>
                      </p>
                      <p class="mt-1 text-base font-semibold text-primary-600">
                        {{ money(item.price * item.qty) }}
                      </p>
                      <!-- A persisted line can go stale: stock changed or the
                           variant was deactivated after it was added. -->
                      <p
                        v-if="item.available === false"
                        class="mt-1 flex items-center gap-1 text-sm font-medium text-rose-500"
                      >
                        <i class="pi pi-exclamation-circle" aria-hidden="true"></i>
                        {{ t('nav.unavailableLine') }}
                      </p>
                      <div class="mt-2 flex items-center gap-2">
                        <button
                          type="button"
                          :aria-label="t('nav.decreaseQty')"
                          class="rounded-md bg-ink-100 p-1.5 text-ink-600 transition duration-200 hover:bg-ink-200 active:scale-90 md:p-2.5"
                          @click="setQty(item, -1)"
                        >
                          <i class="pi pi-minus text-sm md:text-lg" aria-hidden="true"></i>
                        </button>
                        <span class="w-8 text-center text-base font-semibold text-ink-900 md:w-9 md:text-lg">{{
                          item.qty
                        }}</span>
                        <button
                          type="button"
                          :aria-label="t('nav.increaseQty')"
                          :disabled="atStockCap(item)"
                          class="rounded-md bg-ink-100 p-1.5 text-ink-600 transition duration-200 hover:bg-ink-200 active:scale-90 disabled:cursor-not-allowed disabled:opacity-40 md:p-2.5"
                          @click="setQty(item, 1)"
                        >
                          <i class="pi pi-plus text-sm md:text-lg" aria-hidden="true"></i>
                        </button>
                      </div>
                    </div>
                  </li>
                </ul>

                <div v-else class="px-4 py-10 text-center">
                  <i class="pi pi-shopping-cart text-4xl text-ink-300" aria-hidden="true"></i>
                  <p class="mt-3 text-base text-ink-500">{{ t('nav.emptyCart') }}</p>
                  <RouterLink
                    to="/shop"
                    class="mt-3 inline-block text-base font-semibold text-primary-600 hover:text-primary-700"
                    @click="isCartOpen = false"
                  >
                    {{ t('nav.startShopping') }}
                  </RouterLink>
                </div>

                <div v-if="cart.items.length" class="border-t border-ink-100 px-4 py-4">
                  <div class="flex items-center justify-between text-base">
                    <span class="text-ink-500">{{ t('nav.total') }}</span>
                    <span class="text-xl font-bold text-ink-900">{{ money(cart.total) }}</span>
                  </div>
                  <button
                    type="button"
                    class="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-primary-600 py-3 text-base font-semibold text-white shadow-sm transition duration-200 hover:bg-primary-700 active:scale-90"
                    @click="checkout"
                  >
                    <i class="pi pi-check" aria-hidden="true"></i>
                    {{ t('nav.checkout') }}
                  </button>

                  <!-- ======= EMPTY CART =======
                       Two-step in-place confirm (no dialog component): the first
                       click asks, the second clears `cart.clear()`. The pending
                       state resets when the drawer closes. -->
                  <button
                    type="button"
                    class="mt-2 flex w-full items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-semibold transition duration-200 active:scale-90"
                    :class="
                      confirmClear
                        ? 'border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100'
                        : 'border-ink-200 bg-white text-ink-500 hover:border-rose-200 hover:text-rose-600'
                    "
                    @click="emptyCart"
                  >
                    <i class="pi pi-trash" aria-hidden="true"></i>
                    {{ confirmClear ? t('nav.clearCartConfirm') : t('nav.clearCart') }}
                  </button>
                </div>
              </div>
            </transition>
          </div>
        </div>
      </div>
    </div>

    <!-- ======= MOBILE MENU DROPDOWN (full-width) =======
         Shown below the header only on small screens (< md).
         Edit the list of links in the `mobileLinks` array inside <script setup>. -->
    <transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="-translate-y-2 opacity-0"
      enter-to-class="translate-y-0 opacity-100"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="translate-y-0 opacity-100"
      leave-to-class="-translate-y-2 opacity-0"
    >
      <div v-if="isOpen" class="lg:hidden">
        <div class="space-y-1 border-t border-ink-100 bg-white px-4 py-4 sm:px-6 lg:px-8">
          <RouterLink
            v-for="link in mobileLinks"
            :key="link.to"
            :to="link.to"
            class="block rounded-md px-3 py-2.5 text-sm font-medium text-ink-500 transition hover:bg-primary-50 hover:text-primary-600"
            active-class="bg-primary-50 text-primary-600 font-semibold"
            exact-active-class="bg-primary-50 text-primary-600 font-semibold"
            @click="isOpen = false"
          >
            {{ t(link.labelKey) }}
          </RouterLink>

          <!-- ======= DYNAMIC CATEGORY LINKS =======
               Rendered from `categories` (shared catalog store -> GET /categories).
               The small right-side line is the editorial eyebrow from
               src/data/site.js -> categoryEyebrow(slug). -->
          <div class="mt-2 border-t border-ink-100 pt-3">
            <p class="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-ink-400">
              {{ t('nav.categories') }}
            </p>
            <div v-if="isCategoriesLoading" role="status" aria-live="polite" class="space-y-3 px-3 py-2.5">
              <!-- ======= CATEGORIES LOADING SKELETON (replaces the old plain-text loader) ======= -->
              <SkeletonBlock class="h-4 w-3/4" />
              <SkeletonBlock class="h-4 w-1/2" />
              <SkeletonBlock class="h-4 w-2/3" />
            </div>
            <RouterLink
              v-for="cat in categories"
              :key="cat.slug"
              :to="`/category/${cat.slug}`"
              class="block rounded-md px-3 py-2.5 text-sm font-medium text-ink-500 transition hover:bg-primary-50 hover:text-primary-600"
              active-class="bg-primary-50 text-primary-600 font-semibold"
              exact-active-class="bg-primary-50 text-primary-600 font-semibold"
              @click="isOpen = false"
            >
              <span class="flex items-center justify-between">
                <span>{{ cat.title }}</span>
                <span class="text-xs text-ink-400">{{ categoryEyebrow(cat.slug) }}</span>
              </span>
            </RouterLink>
          </div>

          <div class="mt-3 flex gap-3 border-t border-ink-100 pt-4">
            <template v-if="auth.isAuthenticated">
              <p
                class="flex flex-1 items-center gap-2 rounded-md bg-ink-100 px-4 py-2.5 text-sm font-medium text-ink-700"
              >
                <i class="pi pi-user text-xs" aria-hidden="true"></i>
                <span class="truncate">{{ auth.userName }}</span>
              </p>
              <button
                type="button"
                class="flex-1 rounded-md bg-primary-600 px-4 py-2.5 text-center text-sm font-medium text-white shadow-sm transition duration-200 hover:bg-primary-700 active:scale-90"
                @click="handleLogout"
              >
                {{ t('nav.logout') }}
              </button>
            </template>
            <template v-else>
              <RouterLink
                to="/login"
                class="flex-1 rounded-md bg-primary-600 px-4 py-2.5 text-center text-sm font-medium text-white shadow-sm transition duration-200 hover:bg-primary-700 active:scale-90"
                @click="isOpen = false"
              >
                {{ t('nav.login') }}
              </RouterLink>
              <RouterLink
                to="/register"
                class="flex-1 rounded-md bg-ink-100 px-4 py-2.5 text-center text-sm font-medium text-primary-600 transition duration-200 hover:bg-ink-200 active:scale-90"
                @click="isOpen = false"
              >
                {{ t('nav.register') }}
              </RouterLink>
            </template>
          </div>
        </div>
      </div>
    </transition>
  </header>
</template>

<style scoped>
.cart-panel-enter-active {
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}

.cart-panel-leave-active {
  transition:
    opacity 0.15s ease,
    transform 0.15s ease;
}

.cart-panel-enter-from,
.cart-panel-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
</style>
