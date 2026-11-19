<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { sortSizes, useCatalogStore, variantSummary } from '../stores/catalog';
import { useMoney } from '../utils/money';
import { useColorGallery } from '../composables/useColorGallery';
import { useLocaleStore } from '../stores/locale';
import { useCartStore } from '../stores/cart';
import { useToastStore } from '../stores/toast';
import ProductCard from '../components/ProductCard.vue';
import ProductCardSkeleton from '../components/skeletons/ProductCardSkeleton.vue';
import SkeletonBlock from '../components/skeletons/SkeletonBlock.vue';
import ErrorState from '../components/ErrorState.vue';

// ======= SINGLE PRODUCT PAGE (route: /product/:slug) =======
// The API binds products by SLUG, so the route is /product/:slug.
// Data flow: stores/catalog.js -> GET /products/{slug}?lang=...
//   - only the detail (+ its per-color galleries) is fetched up front
//   - the catalog list (category link + "You might also like") is requested
//     lazily, when the related section scrolls into view
//   - the detail is always refetched so variants/stock are fresh
// Stock lives in product.variants[] (size + color), so the customer picks a
// size AND a color, and the quantity is capped by that variant's `quantity`.
const { t } = useI18n();
// Locale-aware price label (`currency.amount`, e.g. "24.99 L.E").
const { money } = useMoney();
const route = useRoute();
const catalog = useCatalogStore();
const localeStore = useLocaleStore();
const cart = useCartStore();
const toast = useToastStore();

const product = ref(null);
const loading = ref(true);
const error = ref(null);
const notFound = ref(false);

// ======= FETCH PRODUCT =======
// `fetchProduct(slug)` calls the detail endpoint only (no catalog list).
// 404 -> dedicated "not found" block; other failures -> error+retry.
const load = async () => {
  loading.value = true;
  error.value = null;
  notFound.value = false;
  product.value = null;

  try {
    product.value = await catalog.fetchProduct(route.params.slug);
  } catch (e) {
    // 404 = the slug really does not exist -> not-found block.
    // Network/5xx = outage -> "temporarily unavailable" + retry (never 404).
    if (e?.status === 404 || e?.code === 'NOT_FOUND') notFound.value = true;
    else error.value = e;
  } finally {
    loading.value = false;
  }
};

// Outage (not a missing product) drives the amber ErrorState + auto-retry.
const unavailable = computed(() => ['OFFLINE', 'SERVER'].includes(error.value?.code));

// Re-run on route change (related product click) and on language switch,
// because the API returns already-localized title/description/color.
watch(() => route.params.slug, load, { immediate: true });
watch(() => localeStore.locale, load);

// ======= IMAGE GALLERY (per color + all) =======
// Selection rules live in src/composables/useColorGallery.js — it is instantiated
// further down, once `variants` and `selectedColor` exist.
// ======= SIZE × COLOR VARIANTS =======
// Variants arrive as one row per size+color (XS..XL × White/Black/Beige/Navy).
// `available` is computed in the store from `isActive` + `quantity > 0`.
// Behaviour (see AGENTS.md → stock rules):
//   - size buttons are TRUTHFUL: disabled only when that size is sold out in
//     every color ("Out of stock").
//   - color buttons are GUIDED: with a size picked, only colors that size has in
//     stock stay clickable ("Not available in {size}" elsewhere).
//   - clicking a size never swaps the color behind the shopper's back; a
//     conflicting color is cleared with an inline hint instead.
const variants = computed(() => product.value?.variants ?? []);
const summary = computed(() => variantSummary(product.value));

const sizes = computed(() => sortSizes(variants.value.map((variant) => variant.size)));

const colors = computed(() => {
  const seen = new Map();
  variants.value.forEach((variant) => {
    if (!seen.has(variant.color)) seen.set(variant.color, variant.colorHex);
  });
  return [...seen.entries()].map(([color, colorHex]) => ({ color, colorHex }));
});

const selectedSize = ref('');
const selectedColor = ref('');

const findVariant = (size, color) =>
  variants.value.find((variant) => variant.size === size && variant.color === color) ?? null;

const selectedVariant = computed(() => findVariant(selectedSize.value, selectedColor.value));

// A size is offered when ANY color has it in stock (independent of the color
// picked) — a struck-through size therefore always means "sold out everywhere".
const isSizeEnabled = (size) => variants.value.some((variant) => variant.size === size && variant.available);

// A color is offered when the chosen size has it in stock. With no size picked
// yet, it is offered when any size has it in stock.
const isColorEnabled = (color) => {
  if (!selectedSize.value) return variants.value.some((variant) => variant.color === color && variant.available);
  return Boolean(findVariant(selectedSize.value, color)?.available);
};

// Swatch tooltip/aria label: the color name when offered, otherwise the reason.
const colorLabel = (color) => {
  if (isColorEnabled(color)) return color;
  return selectedSize.value
    ? t('product.notAvailableInSize', { size: selectedSize.value })
    : t('product.outOfStock');
};

const maxQty = computed(() => Math.max(0, selectedVariant.value?.quantity ?? 0));
// Units of the selected variant already in the cart. The CTA is capped by the
// live stock so a second "add" can never fake a success (see stores/cart.js).
const inCartQty = computed(() => (selectedVariant.value ? cart.qtyOf(selectedVariant.value.id) : 0));
const remaining = computed(() => Math.max(0, maxQty.value - inCartQty.value));
const maxAddable = computed(() => Math.min(remaining.value, 10));
const price = computed(() => selectedVariant.value?.price ?? product.value?.price ?? 0);
const canAdd = computed(() => Boolean(selectedVariant.value?.available) && remaining.value > 0);

// ======= WHY A COLOR IS NOT OFFERED =======
// `conflict` holds the pair that got cleared so the message can be re-rendered
// (and re-translated) without storing a frozen string.
const conflict = ref(null);
const conflictMessage = computed(() =>
  conflict.value ? t('product.colorNotAvailableInSize', conflict.value) : '',
);

const selectSize = (size) => {
  selectedSize.value = size;
  if (!selectedColor.value) {
    conflict.value = null;
    return;
  }
  if (findVariant(size, selectedColor.value)?.available) {
    conflict.value = null;
    return;
  }
  // Never jump to another color silently: clear the choice and explain it.
  conflict.value = { color: selectedColor.value, size };
  selectedColor.value = '';
};

const selectColor = (color) => {
  selectedColor.value = color;
  conflict.value = null;
};

// Default selection = first in-stock variant; otherwise first variant so the
// page still shows the options (add-to-cart stays disabled).
const resetSelection = () => {
  const list = variants.value;
  const first = list.find((variant) => variant.available) ?? list[0] ?? null;
  selectedSize.value = first?.size ?? '';
  selectedColor.value = first?.color ?? '';
  conflict.value = null;
  qty.value = 1;
};

// ======= GALLERY STATE (per color ⇄ all images) =======
// Reads `product.colorGroups` + `variant.colorKey`; see the composable for the
// fallback rules (missing colors endpoint / color without photos → all images).
const {
  activeImage,
  allImages,
  selectedColorGroup,
  hasColorImages,
  showingAll,
  gallery,
  canToggleGallery,
  selectedColorHex,
  mainImageAlt,
  setGalleryMode,
  resetGallery,
} = useColorGallery(product, variants, selectedColor);

// ======= STOCK LABEL =======
// The badge under the price is the single source of truth for the chosen pair.
const LOW_STOCK_THRESHOLD = 5;

const stockState = computed(() => {
  if (!summary.value.hasStock) return 'soldout';
  if (!selectedSize.value || !selectedColor.value) return 'incomplete';
  if (!selectedVariant.value?.available) return 'outofstock';
  return maxQty.value <= LOW_STOCK_THRESHOLD ? 'low' : 'instock';
});

const stockBadge = computed(() => {
  switch (stockState.value) {
    case 'soldout':
      return { icon: 'pi-ban', tone: 'text-rose-600', text: t('product.soldOut') };
    case 'outofstock':
      return { icon: 'pi-times-circle', tone: 'text-rose-500', text: t('product.outOfStock') };
    case 'low':
      return {
        icon: 'pi-exclamation-circle',
        tone: 'text-amber-600',
        text: t('product.lowStock', { count: maxQty.value }),
      };
    case 'incomplete':
      return { icon: 'pi-info-circle', tone: 'text-ink-400', text: t('product.pickColor') };
    default:
      return { icon: 'pi-check-circle', tone: 'text-emerald-600', text: t('product.inStock') };
  }
});

// ======= QUANTITY =======
const qty = ref(1);
const changeQty = (delta) => {
  const ceiling = Math.max(1, maxAddable.value);
  qty.value = Math.min(ceiling, Math.max(1, qty.value + delta));
};

// Reset when the product (or locale) swaps, and re-validate the persisted cart
// lines for this product against the fresh stock/price we just fetched.
watch(product, (value) => {
  resetGallery();
  resetSelection();
  cart.syncProduct(value);
});

// Keep the picker inside the units still allowed (cart + stock), both when the
// variant changes and when the cart itself grows.
watch([selectedVariant, remaining], () => {
  const ceiling = Math.max(1, maxAddable.value);
  if (qty.value > ceiling) qty.value = ceiling;
});

// ======= ADD TO CART =======
const addToCart = () => {
  if (!product.value) return;
  if (!selectedSize.value || !selectedColor.value) {
    toast.error(t('product.selectOptionsFirst'));
    return;
  }
  if (!selectedVariant.value) {
    toast.error(t('product.variantUnavailable'));
    return;
  }
  if (!selectedVariant.value.available) {
    toast.error(t('product.variantOutOfStock'));
    return;
  }

  // `cart.add` returns the units actually added — 0 means the cart already
  // holds every available unit, so no success toast is shown.
  const added = cart.add(product.value, selectedVariant.value, qty.value);
  if (!added) {
    toast.error(t('product.cartFull'));
    return;
  }

  toast.success(
    t('product.addedToCartWithVariant', {
      name: product.value.name,
      size: selectedVariant.value.size,
      color: selectedVariant.value.color,
    }),
  );
  qty.value = 1;
};

// ======= CATEGORY + RELATED =======
// The product payload only carries `categoryName` (English, stable), so the
// category object is matched by name: it appears as soon as /categories lands —
// the page does not wait for it (the breadcrumb shows the plain name meanwhile).
const category = computed(() => {
  const value = product.value;
  if (!value) return null;
  return (
    catalog.categories.find((entry) => entry.name === value.categoryName) ??
    (value.category ? catalog.categoryBySlug(value.category) : null)
  );
});
const categoryTitle = computed(() => category.value?.title || product.value?.categoryName || '');
const categorySlug = computed(() => category.value?.slug || product.value?.category || '');

// ---- Lazy "You might also like" ----
// The grid needs the shared product list (GET /products), which the detail page
// must NOT pay for up front. The request starts only when the section scrolls
// into view (rootMargin gives it a head start), then reuses the same cached list
// as Home/Shop. While the list is unknown the section shows card skeletons so
// the layout does not jump; a failed/empty list simply hides the section.
const relatedSection = ref(null);
const relatedRequested = ref(false);

const related = computed(() => (product.value ? catalog.relatedTo(product.value, 4) : []));
const relatedLoading = computed(() => !catalog.error && !catalog.productsReady && !catalog.products.length);
const showRelated = computed(() => relatedLoading.value || related.value.length > 0);

let relatedObserver = null;

const requestRelated = () => {
  if (relatedRequested.value) return;
  relatedRequested.value = true;
  // Shared store + per-locale cache: no duplicate request if Home/Shop already
  // fetched the list, and none at all if this section is never reached.
  catalog.loadProducts();
};

onMounted(() => {
  if (typeof IntersectionObserver === 'undefined') {
    // Older browsers / SSR: no observer, load straight away.
    requestRelated();
    return;
  }
  relatedObserver = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      requestRelated();
      relatedObserver?.disconnect();
      relatedObserver = null;
    },
    { rootMargin: '300px 0px' },
  );
  if (relatedSection.value) relatedObserver.observe(relatedSection.value);
});

// The section only mounts once the product has loaded, so the observer has to
// pick up the element when the template ref appears.
watch(relatedSection, (element) => {
  if (element && relatedObserver) relatedObserver.observe(element);
});

onBeforeUnmount(() => {
  relatedObserver?.disconnect();
  relatedObserver = null;
});

// Trust features are UI chrome -> translated via i18n (product.feature*).
const features = [
  { icon: 'pi-truck', labelKey: 'product.featureShipping' },
  { icon: 'pi-credit-card', labelKey: 'product.featureSecure' },
  { icon: 'pi-shield', labelKey: 'product.featureSustainable' },
];
</script>

<template>
  <main>
    <!-- ======= PRODUCT DETAIL SKELETON (slow connection) ======= -->
    <section v-if="loading" class="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8" role="status" aria-live="polite">
      <span class="sr-only">{{ $t('loading.placeholder') }}</span>
      <SkeletonBlock class="mb-6 h-4 w-56" />
      <div class="grid grid-cols-1 gap-10 lg:grid-cols-2">
        <div class="space-y-3">
          <SkeletonBlock class="aspect-[4/5] w-full rounded-3xl" />
          <div class="flex gap-3">
            <SkeletonBlock v-for="n in 3" :key="n" class="h-20 w-20 rounded-xl" />
          </div>
        </div>
        <div class="flex flex-col justify-center space-y-4">
          <SkeletonBlock class="h-5 w-32" />
          <SkeletonBlock class="h-10 w-3/4" />
          <SkeletonBlock class="h-4 w-40" />
          <SkeletonBlock class="h-9 w-28" />
          <SkeletonBlock class="h-5 w-full" />
          <SkeletonBlock class="h-5 w-5/6" />
          <SkeletonBlock class="h-5 w-2/3" />
          <SkeletonBlock class="h-4 w-32" />
          <SkeletonBlock class="h-11 w-full" />
          <div class="flex gap-4 pt-2">
            <SkeletonBlock class="h-11 w-32" />
            <SkeletonBlock class="h-11 w-44" />
          </div>
        </div>
      </div>
    </section>

    <!-- ======= ERROR + RETRY (API down / slow network) =======
         Amber "temporarily unavailable" state with auto-retry. A missing
         product slug is handled by the 404 block below instead. -->
    <ErrorState
      v-else-if="error"
      :message="error.message"
      :offline="unavailable"
      :auto-retry="unavailable ? 15 : 0"
      @retry="load"
    />

    <!-- ======= PRODUCT NOT FOUND (unknown slug / 404) ======= -->
    <div v-else-if="notFound || !product" class="mx-auto max-w-7xl px-4 py-24 text-center" data-aos="fade-up">
      <i class="pi pi-tag text-5xl text-ink-300" aria-hidden="true"></i>
      <h1 class="mt-4 text-2xl font-bold text-ink-900">{{ $t('product.notFound') }}</h1>
      <p class="mt-2 text-sm text-ink-500">{{ $t('product.notFoundHint') }}</p>
      <RouterLink
        to="/shop"
        class="mt-6 inline-block rounded-md bg-primary-600 px-5 py-2.5 text-sm font-medium text-white transition duration-200 hover:bg-primary-700 active:scale-90"
      >
        {{ $t('product.browseShop') }}
      </RouterLink>
    </div>

    <!-- ======= PRODUCT DETAIL ======= -->
    <template v-else>
      <section class="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
        <!-- ======= BREADCRUMB (slugs come from the API) ======= -->
        <nav class="mb-6 text-sm text-ink-500" data-aos="fade-up">
          <RouterLink to="/" class="hover:text-primary-600">{{ $t('product.home') }}</RouterLink>
          <span class="mx-2 text-ink-300">/</span>
          <RouterLink v-if="categorySlug" :to="`/category/${categorySlug}`" class="hover:text-primary-600">
            {{ categoryTitle }}
          </RouterLink>
          <span v-else class="text-ink-400">{{ categoryTitle }}</span>
          <span class="mx-2 text-ink-300">/</span>
          <span class="font-medium text-ink-900">{{ product.name }}</span>
        </nav>

        <div class="grid grid-cols-1 gap-10 lg:grid-cols-2">
          <!-- ======= IMAGE GALLERY (per color + all) =======
               Photos come from GET /products/{slug} (product gallery) and from
               GET /products/{slug}/colors (one gallery per color). The frame
               shows the photos of the color picked below; the pills switch to
               every photo of the product. Click a thumbnail to swap the image. -->
          <div class="space-y-3" data-aos="fade-up">
            <div class="overflow-hidden rounded-3xl bg-white shadow-sm">
              <img
                :src="gallery[activeImage] || product.image"
                :alt="mainImageAlt"
                class="aspect-[4/5] w-full object-cover"
              />
            </div>

            <!-- ======= GALLERY FILTER (this color ⇄ all images) =======
                 Only rendered when the color's gallery is a real subset. No
                 data-aos here: the pills re-render on color change. -->
            <div
              v-if="canToggleGallery"
              role="group"
              :aria-label="$t('product.galleryFilter')"
              class="flex flex-wrap items-center gap-2"
            >
              <button
                type="button"
                :aria-pressed="!showingAll"
                class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition duration-200 active:scale-90"
                :class="
                  !showingAll
                    ? 'border-primary-600 bg-primary-600 text-white shadow-sm'
                    : 'border-ink-200 bg-white text-ink-600 hover:border-primary-400 hover:text-primary-600'
                "
                @click="setGalleryMode('color')"
              >
                <span
                  class="h-2 w-2 rounded-full ring-1 ring-ink-900/20"
                  :style="{ backgroundColor: selectedColorHex }"
                  aria-hidden="true"
                ></span>
                {{ selectedColor || $t('product.thisColor') }}
              </button>
              <button
                type="button"
                :aria-pressed="showingAll"
                class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition duration-200 active:scale-90"
                :class="
                  showingAll
                    ? 'border-primary-600 bg-primary-600 text-white shadow-sm'
                    : 'border-ink-200 bg-white text-ink-600 hover:border-primary-400 hover:text-primary-600'
                "
                @click="setGalleryMode('all')"
              >
                <i class="pi pi-images" aria-hidden="true"></i>
                {{ $t('product.allImages') }} ({{ allImages.length }})
              </button>
            </div>

            <!-- Honest fallback: the API knows this color but has no photos for
                 it yet, so the frame above is showing the full gallery. -->
            <p
              v-if="selectedColorGroup && !hasColorImages"
              class="flex items-center gap-1.5 text-xs font-medium text-ink-500"
            >
              <i class="pi pi-info-circle" aria-hidden="true"></i>
              {{ $t('product.noColorImages', { color: selectedColor }) }}
            </p>

            <div v-if="gallery.length > 1" class="flex flex-wrap gap-3">
              <button
                v-for="(image, index) in gallery"
                :key="image"
                type="button"
                class="overflow-hidden rounded-xl ring-2 transition duration-200 hover:ring-primary-300 active:scale-90"
                :class="index === activeImage ? 'ring-primary-600' : 'ring-ink-100'"
                :aria-label="$t('product.viewImage', { n: index + 1 })"
                :aria-pressed="index === activeImage"
                @click="activeImage = index"
              >
                <img :src="image" :alt="`${mainImageAlt} ${index + 1}`" class="h-20 w-20 object-cover" />
              </button>
            </div>
          </div>

          <!-- ======= PRODUCT INFO ======= -->
          <div class="flex flex-col" data-aos="fade-up">
            <p
              class="inline-flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-primary-500"
            >
              <i class="pi pi-tag" aria-hidden="true"></i>
              {{ categoryTitle }}
            </p>
            <h1 class="mt-2 text-3xl font-bold text-ink-900 sm:text-4xl">{{ product.name }}</h1>

            <p class="mt-5 text-3xl font-bold text-primary-600">
              {{ money(price) }}
            </p>

            <!-- ======= STOCK LABEL (single source of truth for size + color) =======
                 States: In stock / Only N left / Out of stock (pair) / Sold out
                 (whole product) / Pick a color (selection incomplete).
                 Announced politely so screen readers hear the change on click. -->
            <p
              class="mt-2 flex items-center gap-1.5 text-sm font-medium"
              :class="stockBadge.tone"
              role="status"
              aria-live="polite"
            >
              <i class="pi" :class="stockBadge.icon" aria-hidden="true"></i>
              {{ stockBadge.text }}
            </p>

            <p class="mt-4 leading-relaxed text-ink-500">
              {{ product.description || $t('product.noDescription') }}
            </p>

            <!-- ======= SIZE SELECTOR =======
                 Sizes come from product.variants[].size, sorted by the canonical
                 scale (XS → XL). A size is DISABLED only when it is sold out in
                 every color — never because of the color currently picked. -->
            <div class="mt-6">
              <p class="text-sm font-semibold text-ink-700">{{ $t('product.selectSize') }}</p>

              <div
                role="group"
                :aria-label="t('product.selectSize')"
                :aria-describedby="conflictMessage ? 'variant-hint' : undefined"
                class="mt-3 flex flex-wrap gap-2"
              >
                <button
                  v-for="size in sizes"
                  :key="size"
                  type="button"
                  :disabled="!isSizeEnabled(size)"
                  :aria-pressed="selectedSize === size"
                  :title="isSizeEnabled(size) ? undefined : t('product.outOfStock')"
                  class="min-w-12 rounded-lg border px-4 py-2.5 text-sm font-semibold transition duration-200 active:scale-90 disabled:cursor-not-allowed"
                  :class="
                    !isSizeEnabled(size)
                      ? 'border-ink-100 bg-ink-50 text-ink-300 line-through decoration-ink-300'
                      : selectedSize === size
                        ? 'border-primary-600 bg-primary-600 text-white shadow-sm'
                        : 'border-ink-200 bg-white text-ink-700 hover:border-primary-400 hover:text-primary-600'
                  "
                  @click="selectSize(size)"
                >
                  {{ size }}
                </button>
              </div>
            </div>

            <!-- ======= COLOR SELECTOR =======
                 Colors come from product.variants[].color + colorHex swatch.
                 With a size picked, only colors that size has in stock are
                 clickable ("Not available in {size}" otherwise). -->
            <div class="mt-6">
              <p class="text-sm font-semibold text-ink-700">
                {{ $t('product.selectColor') }}
                <span v-if="selectedColor" class="font-normal text-ink-400">· {{ selectedColor }}</span>
              </p>

              <div
                role="group"
                :aria-label="t('product.selectColor')"
                :aria-describedby="conflictMessage ? 'variant-hint' : undefined"
                class="mt-3 flex flex-wrap gap-2.5"
              >
                <button
                  v-for="color in colors"
                  :key="color.color"
                  type="button"
                  :disabled="!isColorEnabled(color.color)"
                  :aria-pressed="selectedColor === color.color"
                  :aria-label="colorLabel(color.color)"
                  :title="colorLabel(color.color)"
                  class="flex h-10 w-10 items-center justify-center rounded-full ring-2 ring-offset-2 transition duration-200 active:scale-90 disabled:cursor-not-allowed disabled:opacity-40"
                  :class="
                    selectedColor === color.color ? 'ring-primary-600' : 'ring-ink-200 hover:ring-primary-300'
                  "
                  @click="selectColor(color.color)"
                >
                  <span
                    class="h-7 w-7 rounded-full ring-1 ring-ink-900/10"
                    :style="{ backgroundColor: color.colorHex }"
                  ></span>
                </button>
              </div>

              <!-- The cleared color choice is explained here instead of being
                   swapped silently when the shopper picks another size. -->
              <p
                v-if="conflictMessage"
                id="variant-hint"
                class="mt-2 flex items-center gap-1 text-xs font-medium text-amber-600"
              >
                <i class="pi pi-info-circle" aria-hidden="true"></i>
                {{ conflictMessage }}
              </p>
            </div>

            <!-- ======= QTY + ADD TO CART =======
                 Quantity is capped by BOTH the variant's remaining stock and the
                 units already in the cart (max 10 per add). The CTA is disabled
                 as soon as the cart holds every available unit, so a second
                 "add" can never show a fake success toast. -->
            <div class="mt-7 flex flex-col gap-4 sm:flex-row sm:items-center">
              <div class="flex items-center gap-1 rounded-lg border border-ink-200 bg-white p-1">
                <button
                  type="button"
                  :aria-label="t('product.decreaseQty')"
                  class="rounded-md p-2 text-ink-600 transition duration-200 hover:bg-ink-100 active:scale-90 disabled:opacity-40"
                  :disabled="qty <= 1"
                  @click="changeQty(-1)"
                >
                  <i class="pi pi-minus text-xs" aria-hidden="true"></i>
                </button>
                <span class="w-8 text-center text-sm font-semibold text-ink-900">{{ qty }}</span>
                <button
                  type="button"
                  :aria-label="t('product.increaseQty')"
                  class="rounded-md p-2 text-ink-600 transition duration-200 hover:bg-ink-100 active:scale-90 disabled:opacity-40"
                  :disabled="qty >= Math.max(1, maxAddable)"
                  @click="changeQty(1)"
                >
                  <i class="pi pi-plus text-xs" aria-hidden="true"></i>
                </button>
              </div>

              <button
                type="button"
                :disabled="!canAdd"
                class="flex flex-1 items-center justify-center gap-2 rounded-lg bg-primary-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition duration-200 hover:bg-primary-700 active:scale-90 disabled:cursor-not-allowed disabled:bg-ink-300"
                @click="addToCart"
              >
                <i class="pi pi-cart-plus" aria-hidden="true"></i>
                {{
                  selectedVariant?.available && remaining === 0 ? $t('product.inCartMax') : $t('product.addToCart')
                }}
              </button>
            </div>

            <!-- Every unit of this size/color is already in the cart: say so
                 instead of leaving the shopper guessing why the CTA is grey. -->
            <p
              v-if="selectedVariant?.available && remaining === 0"
              class="mt-2 flex items-center gap-1 text-xs font-medium text-amber-600"
            >
              <i class="pi pi-check-circle" aria-hidden="true"></i>
              {{ $t('product.cartHasAll', { count: maxQty }) }}
            </p>

            <!-- ======= TRUST FEATURES ======= -->
            <ul class="mt-8 space-y-3 border-t border-ink-100 pt-6">
              <li
                v-for="feature in features"
                :key="feature.labelKey"
                class="flex items-center gap-3 text-sm text-ink-500"
              >
                <i class="pi text-primary-500" :class="feature.icon" aria-hidden="true"></i>
                {{ $t(feature.labelKey) }}
              </li>
            </ul>
          </div>
        </div>
      </section>

      <!-- ======= RELATED PRODUCTS (lazy) =======
           Same category, up to 4 items from the shared catalog store. The store
           is only asked for the product list when this section scrolls into view
           (see `requestRelated`), so opening a product costs no catalog query.
           Skeletons mirror the 4-card grid while the list is on its way.
           No data-aos here: the section can mount after AOS has scanned. -->
      <section v-if="showRelated" ref="relatedSection" class="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
        <div class="mb-6 flex items-center justify-between">
          <h2 class="text-xl font-bold text-ink-900">{{ $t('product.related') }}</h2>
          <RouterLink
            v-if="categorySlug"
            :to="`/category/${categorySlug}`"
            class="text-sm font-semibold text-primary-600 hover:text-primary-700"
          >
            {{ $t('product.viewAll') }}
          </RouterLink>
        </div>

        <div
          v-if="relatedLoading"
          class="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4"
          role="status"
          aria-live="polite"
        >
          <span class="sr-only">{{ $t('loading.placeholder') }}</span>
          <ProductCardSkeleton v-for="n in 4" :key="n" />
        </div>
        <div v-else class="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          <ProductCard v-for="item in related" :key="item.id" :product="item" />
        </div>
      </section>
    </template>
  </main>
</template>
