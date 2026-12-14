<script setup>
import { computed, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../stores/auth';
import { useCatalogStore } from '../stores/catalog';

// ======= SITE FOOTER (global — rendered by App.vue on every page) =======
// Shown under every route (home, shop, category, product, about, auth, checkout,
// 404). Content is UI chrome + real routes, so it never invents pages:
//   - Shop column: real categories from GET /categories (shared catalog store);
//     when the API is unreachable it degrades to the "All products" link only.
//   - Account column: switches between Sign in / Register and Checkout based on
//     the auth store, mirroring the navbar.
//   - Company column: About + the About page's contact section (`/about#contact`,
//     whose details come from GET /about).
// The year is computed locally; labels live in src/i18n/locales/{en,ar}.js under
// `footer.*` (plus the existing `nav.*` / `checkout.cashOnDelivery` keys).
const { t } = useI18n();
const auth = useAuthStore();
const catalog = useCatalogStore();

// Navbar already asks for categories; the store de-duplicates the request, so
// calling it here keeps the footer self-sufficient on any layout.
onMounted(() => catalog.loadCategories());

const year = new Date().getFullYear();
const categories = computed(() => catalog.categories.slice(0, 4));

// Link styling is shared by every column link (Tailwind only, no custom CSS).
const linkClass =
  'text-sm text-ink-300 transition duration-200 hover:text-white hover:underline underline-offset-4';
</script>

<template>
  <!-- ======= GLOBAL FOOTER =======
       Edit the columns below. Routes that exist today: /, /shop,
       /category/{slug}, /about (+ #contact), /login, /register, /checkout.
       Text: src/i18n/locales/en.js + ar.js -> `footer.*`.
       Dark theme uses the `ink` scale from tailwind.config.js. -->
  <footer class="mt-auto bg-ink-900 text-ink-300">
    <!-- No AOS here: the footer is global and on short pages (login, 404) it is
         already in view at first paint — AOS would hold it at opacity:0 until a
         scroll. Structural/global blocks stay always visible. -->
    <div class="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
      <div class="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr]">
        <!-- ======= BRAND + TAGLINE ======= -->
        <div>
          <RouterLink
            to="/"
            class="inline-flex items-center gap-2 text-lg font-bold text-white transition duration-200 hover:text-primary-300"
          >
            <i class="pi pi-shopping-bag text-primary-400" aria-hidden="true"></i>
            {{ $t('brand') }}
          </RouterLink>
          <p class="mt-3 max-w-xs text-sm leading-relaxed text-ink-400">
            {{ $t('footer.tagline') }}
          </p>
          <RouterLink
            to="/about#contact"
            class="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-primary-300 transition duration-200 hover:text-primary-200 active:scale-90"
          >
            <i class="pi pi-envelope text-xs" aria-hidden="true"></i>
            {{ $t('footer.contact') }}
          </RouterLink>
        </div>

        <!-- ======= SHOP (real categories from the API) ======= -->
        <div>
          <h2 class="text-xs font-semibold uppercase tracking-wider text-white">
            {{ $t('footer.shopTitle') }}
          </h2>
          <ul class="mt-4 space-y-2.5">
            <li>
              <RouterLink to="/shop" :class="linkClass">{{ $t('footer.allProducts') }}</RouterLink>
            </li>
            <li v-for="category in categories" :key="category.slug">
              <RouterLink :to="`/category/${category.slug}`" :class="linkClass">
                {{ category.title }}
              </RouterLink>
            </li>
          </ul>
        </div>

        <!-- ======= ACCOUNT (mirrors the navbar auth state) ======= -->
        <div>
          <h2 class="text-xs font-semibold uppercase tracking-wider text-white">
            {{ $t('footer.accountTitle') }}
          </h2>
          <ul class="mt-4 space-y-2.5">
            <template v-if="auth.isAuthenticated">
              <li>
                <RouterLink to="/checkout" :class="linkClass">{{ $t('nav.checkout') }}</RouterLink>
              </li>
            </template>
            <template v-else>
              <li>
                <RouterLink to="/login" :class="linkClass">{{ $t('nav.login') }}</RouterLink>
              </li>
              <li>
                <RouterLink to="/register" :class="linkClass">{{ $t('nav.register') }}</RouterLink>
              </li>
            </template>
          </ul>
        </div>

        <!-- ======= COMPANY ======= -->
        <div>
          <h2 class="text-xs font-semibold uppercase tracking-wider text-white">
            {{ $t('footer.companyTitle') }}
          </h2>
          <ul class="mt-4 space-y-2.5">
            <li>
              <RouterLink to="/about" :class="linkClass">{{ $t('nav.about') }}</RouterLink>
            </li>
            <li>
              <RouterLink to="/about#contact" :class="linkClass">{{ $t('footer.contact') }}</RouterLink>
            </li>
          </ul>
        </div>
      </div>

      <!-- ======= BOTTOM BAR (year + payment facts) ======= -->
      <div
        class="mt-12 flex flex-col gap-3 border-t border-ink-800 pt-6 text-xs text-ink-400 sm:flex-row sm:items-center sm:justify-between"
      >
        <p>© {{ year }} {{ $t('brand') }}. {{ $t('footer.rights') }}</p>
        <p class="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span class="inline-flex items-center gap-1.5">
            <i class="pi pi-wallet" aria-hidden="true"></i>
            {{ $t('checkout.cashOnDelivery') }}
          </span>
          <span class="inline-flex items-center gap-1.5">
            <i class="pi pi-tag" aria-hidden="true"></i>
            {{ $t('footer.currency') }}
          </span>
        </p>
      </div>
    </div>
  </footer>
</template>
