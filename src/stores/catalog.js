import { defineStore } from 'pinia';
import { getCategories, getProduct, getProductColors, getProducts } from '../api/catalog';
import { i18n } from '../i18n';
import { useLocaleStore } from './locale';

// ======= CATALOG STORE (single source of truth for shop data) =======
// Fetches GET /categories and GET /products, each ONCE per locale per resource,
// and normalizes the API shapes into what the UI needs. Everything the components
// render (home, shop, category, product, cart, related) comes from here.
//
// Loading is split on purpose (fewer API calls, nothing fetched before it is
// needed):
//   - `loadCategories()` -> /categories only. The Navbar menu and the product
//     breadcrumb need nothing more.
//   - `loadProducts()`   -> /products only. Home / Shop / Category / the product
//     page's lazily-revealed "You might also like" grid.
//   - `load()`           -> both, each part de-duplicated against the other.
//   - `fetchProduct()`   -> /products/{slug} + /products/{slug}/colors only. It
//     never pulls the catalog list.
//
// Normalized product:
//   { id, slug, name (localized), baseName (EN), description, price,
//     isFeatured, category (slug), categoryName (EN), images[], allImages,
//     image, colorGroups[], variants: [{ id, size, color, colorHex, colorKey,
//     sku, price, quantity, active, available }] }
//
// `colorGroups` comes from GET /products/{slug}/colors (detail page only) and
// carries one photo gallery per color; `variant.colorKey` links a size×color row
// to its gallery. `images` stays the product-level gallery while `allImages` is
// the de-duplicated union used by the "All images" view.
//
// API gaps handled client-side (documented, not removed):
//   - shop filters / sort / search / pagination (no query support server-side)
//   - product -> category mapping via `categoryName` (both sides are English)
const FALLBACK_IMAGE =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000">' +
      '<rect width="800" height="1000" fill="#f3e8ff"/>' +
      '<circle cx="400" cy="500" r="90" fill="#e9d5ff"/>' +
      '</svg>',
  );

const toNumber = (value, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

// ======= CANONICAL SIZE ORDER =======
// `variants[].sortOrder` is 0 on every row and the API array order is arbitrary
// (S, XS, XL, M, L), so the UI sorts sizes itself. Unknown sizes (e.g. "One
// Size") keep the API order after the known ones.
// TODO(api): replace with a `sizeSortOrder` column when the API exposes one.
export const SIZE_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', '4XL', '5XL'];

export const sizeRank = (size) => {
  const index = SIZE_ORDER.indexOf(String(size ?? '').toUpperCase());
  return index === -1 ? SIZE_ORDER.length : index;
};

export const sortSizes = (sizes) =>
  [...new Set(sizes)].sort((a, b) => sizeRank(a) - sizeRank(b) || String(a).localeCompare(String(b)));

// ======= STOCK SUMMARY =======
// Shared by the product page (sold-out state) and the product cards (badge).
// `soldOut` is true when the product exists but no variant can be bought.
export const variantSummary = (product) => {
  const list = product?.variants ?? [];
  const inStockCount = list.filter((variant) => variant.available).length;

  return {
    totalVariants: list.length,
    inStockCount,
    hasStock: inStockCount > 0,
    soldOut: inStockCount === 0,
  };
};

const mapVariant = (variant, productPrice, colorKey = '') => ({
  id: variant.id,
  size: variant.size,
  color: variant.color,
  colorHex: variant.colorHex,
  // Links this size×color row to its gallery in `colorGroups` ('' when the
  // /colors endpoint did not answer — the gallery then falls back to all images).
  colorKey,
  sku: variant.sku,
  // Variant price is an override; null means "use the product price".
  price: variant.price == null ? productPrice : toNumber(variant.price, productPrice),
  quantity: toNumber(variant.quantity),
  // `isActive: false` variants are kept (not filtered out) so the selector can
  // show a deactivated size/color as unavailable instead of making it vanish.
  active: variant.isActive !== false,
  available: variant.isActive !== false && toNumber(variant.quantity) > 0,
});

// ======= PER-COLOR GALLERY GROUP =======
// Shape from GET /products/{slug}/colors. `images` are already de-duplicated by
// the backend (photos live on the variant rows), so we only drop empty URLs.
const mapColorGroup = (group) => ({
  key: group.key || String(group.name ?? '').toLowerCase(),
  name: group.name || '',
  colorHex: group.colorHex || '',
  inStock: Boolean(group.inStock),
  images: (group.images ?? []).map((image) => image.url).filter(Boolean),
  // Variant ids let us link every size×color row to this color without relying
  // on the localized color name matching exactly.
  variantIds: (group.sizes ?? []).map((size) => size.variantId).filter((id) => id != null),
});

const mapProduct = (product, categorySlugByName, colors = []) => {
  const price = toNumber(product.price);
  const images = (product.images ?? []).map((image) => image.url).filter(Boolean);
  const colorGroups = (colors ?? []).map(mapColorGroup);

  // variantId -> color key (authoritative link), plus a localized-name fallback
  // for any variant the colors payload does not list.
  const colorKeyById = new Map();
  const colorKeyByName = new Map();
  colorGroups.forEach((group) => {
    group.variantIds.forEach((id) => colorKeyById.set(id, group.key));
    if (group.name) colorKeyByName.set(group.name.trim().toLowerCase(), group.key);
  });

  // Union used by the "All images" toggle: product gallery first, then every
  // color photo (a color photo may not be in the product-level gallery).
  const allImages = [...new Set([...images, ...colorGroups.flatMap((group) => group.images)])];

  return {
    id: product.id,
    slug: product.slug,
    // `title` is the localized display name; `name` is always English.
    name: product.title || product.name,
    baseName: product.name,
    description: product.description || '',
    price,
    isFeatured: Boolean(product.isFeatured),
    categoryName: product.categoryName || '',
    category: categorySlugByName[product.categoryName] || '',
    images,
    allImages,
    image: images[0] || allImages[0] || FALLBACK_IMAGE,
    colorGroups,
    // Sorted by the canonical size scale (XS → XXL); colors keep the API order.
    variants: (product.variants ?? [])
      .map((variant) =>
        mapVariant(
          variant,
          price,
          colorKeyById.get(variant.id) ||
            colorKeyByName.get(
              String(variant.color ?? '')
                .trim()
                .toLowerCase(),
            ) ||
            '',
        ),
      )
      .sort((a, b) => sizeRank(a.size) - sizeRank(b.size)),
  };
};

const mapCategory = (category) => {
  const images = (category.images ?? []).map((image) => image.url).filter(Boolean);

  return {
    id: category.id,
    slug: category.slug,
    name: category.name, // English base name (matching key)
    title: category.title || category.name, // localized
    description: category.description || '',
    count: toNumber(category.productsCount),
    sortOrder: toNumber(category.sortOrder),
    images,
    image: images[0] || FALLBACK_IMAGE,
  };
};

// Shared in-flight requests, one per resource: the Navbar (categories only), a
// view (categories + products) and the product page's lazy related grid asking
// at the same time still produce ONE round-trip per endpoint, never duplicates.
let inflightCategories = null;
let inflightCategoriesLocale = null;
let inflightProducts = null;
let inflightProductsLocale = null;

// ======= LAST-GOOD SNAPSHOT (degraded mode) =======
// The normalized catalog is mirrored to sessionStorage after every successful
// load. When the backend is unreachable we keep showing it with a "saved data"
// notice (ConnectivityBanner) instead of a blank page or fake products.
// sessionStorage (not localStorage) keeps it per-tab and clears on tab close.
const CACHE_KEY = 'catalog_cache_v2';

const readCache = () => {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const parsed = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
    if (!parsed || !Array.isArray(parsed.categories) || !Array.isArray(parsed.products)) return null;
    return parsed;
  } catch {
    return null;
  }
};

const writeCache = (locale, categories, products) => {
  try {
    if (typeof sessionStorage === 'undefined') return;
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ locale, categories, products, savedAt: Date.now() }));
  } catch {
    // storage full/blocked — caching is best-effort only
  }
};

// Union of the per-endpoint errors (a failed categories call must not erase a
// products error, and vice versa).
const firstError = (state) => state.categoriesError || state.productsError || null;

export const useCatalogStore = defineStore('catalog', {
  state: () => ({
    categories: [],
    products: [],
    // Locale each list currently holds (null = not loaded for the active one).
    categoriesLocale: null,
    productsLocale: null,
    // Locale of the last COMPLETE snapshot written to sessionStorage.
    locale: null,
    // Split counters: `loading` stays the flag the views already watch, while the
    // per-part ones let a section skeleton only the list it actually renders.
    pendingCategories: 0,
    pendingProducts: 0,
    categoriesError: null,
    productsError: null,
    // True when the visible catalog comes from the last-good snapshot because
    // a refresh failed. Views/banner can label it as possibly out of date.
    isStale: false,
    cachedAt: null,
  }),
  getters: {
    hasData: (state) => state.categories.length > 0 || state.products.length > 0,
    loading: (state) => state.pendingCategories > 0 || state.pendingProducts > 0,
    categoriesLoading: (state) => state.pendingCategories > 0,
    productsLoading: (state) => state.pendingProducts > 0,
    // "Is this list already the active locale?" — sections use it to skeleton the
    // first paint instead of flashing an empty grid.
    categoriesReady: (state) => state.categoriesLocale === useLocaleStore().locale,
    productsReady: (state) => state.productsLocale === useLocaleStore().locale,
    error: (state) => firstError(state),
    isLoaded: (state) => state.categoriesLocale !== null && state.productsLocale !== null && !firstError(state),
    // Error taxonomy from src/api/client.js. `isUnavailable` = the shop can't be
    // reached right now (offline or 5xx) -> show "temporarily unavailable",
    // never the 404 page.
    isOffline: (state) => firstError(state)?.code === 'OFFLINE',
    isUnavailable: (state) => ['OFFLINE', 'SERVER'].includes(firstError(state)?.code),
    categoryBySlug: (state) => (slug) => state.categories.find((category) => category.slug === slug) ?? null,
    productBySlug: (state) => (slug) => state.products.find((product) => product.slug === slug) ?? null,
    productsByCategory: (state) => (slug) => state.products.filter((product) => product.category === slug),
    featuredProducts: (state) => state.products.filter((product) => product.isFeatured),
    relatedTo:
      (state) =>
      (product, limit = 4) => {
        if (!product) return [];
        // Match on the stable English category name so the related grid works
        // before /categories has answered (no dependency on the slug mapping).
        const { categoryName, category } = product;
        if (!categoryName && !category) return [];
        return state.products
          .filter(
            (item) =>
              item.id !== product.id &&
              (categoryName ? item.categoryName === categoryName : item.category === category),
          )
          .slice(0, limit);
      },
    categorySlugByName: (state) =>
      Object.fromEntries(state.categories.map((category) => [category.name, category.slug])),
  },
  actions: {
    // Hydrates the catalog from the last-good snapshot for `locale`.
    // Returns true when something could be restored.
    applyCache(locale) {
      const cache = readCache();
      if (!cache || cache.locale !== locale) return false;

      this.categories = cache.categories;
      this.products = cache.products;
      this.categoriesLocale = locale;
      this.productsLocale = locale;
      this.locale = locale;
      this.cachedAt = cache.savedAt ?? null;
      return this.hasData;
    },

    // A locale switch must never mix languages: restore that locale's snapshot
    // when we have one, otherwise drop the lists so skeletons show.
    ensureLocale(locale) {
      if (this.categoriesLocale === locale && this.productsLocale === locale) return;
      if (this.applyCache(locale)) {
        this.isStale = false;
        return;
      }
      if (this.categoriesLocale !== locale) {
        this.categories = [];
        this.categoriesLocale = null;
      }
      if (this.productsLocale !== locale) {
        this.products = [];
        this.productsLocale = null;
      }
      this.locale = null;
      this.cachedAt = null;
      this.isStale = false;
    },

    // Products can be mapped before /categories answered, so the category slug
    // is linked as soon as the categories list exists (order-independent).
    linkProductCategories() {
      const slugs = this.categorySlugByName;
      this.products.forEach((product) => {
        const slug = slugs[product.categoryName];
        if (slug) product.category = slug;
      });
    },

    // Only a complete, single-locale catalog is worth persisting.
    persistSnapshot() {
      if (!this.categoriesLocale || this.categoriesLocale !== this.productsLocale) return;
      this.locale = this.categoriesLocale;
      this.cachedAt = Date.now();
      writeCache(this.locale, this.categories, this.products);
    },

    // Keep the last-good catalog visible and flag it as saved data. Views show
    // the full error block only when there is nothing to show.
    fail(part, error) {
      if (part === 'categories') this.categoriesError = error;
      else this.productsError = error;
      this.isStale = this.hasData;
    },

    // ---- categories only (Navbar menu, breadcrumb links) ----
    // One request instead of two: the nav does not need the product list.
    async loadCategories({ force = false } = {}) {
      const { locale } = useLocaleStore();
      this.ensureLocale(locale);

      if (!force && this.categoriesLocale === locale) return;
      if (!force && inflightCategories && inflightCategoriesLocale === locale) return inflightCategories;

      inflightCategoriesLocale = locale;
      this.categoriesError = null;
      this.pendingCategories += 1;

      inflightCategories = (async () => {
        try {
          const response = await getCategories(locale);
          this.categories = (response?.data ?? []).map(mapCategory);
          this.categoriesLocale = locale;
          this.linkProductCategories();
          this.persistSnapshot();
        } catch (error) {
          this.fail('categories', error);
        } finally {
          this.pendingCategories -= 1;
          inflightCategories = null;
          inflightCategoriesLocale = null;
        }
      })();

      return inflightCategories;
    },

    // ---- products only (Home, Shop, Category, product page's related grid) ----
    async loadProducts({ force = false } = {}) {
      const { locale } = useLocaleStore();
      this.ensureLocale(locale);

      // Guard on the locale marker, not `.length`: an empty catalog is a valid
      // API answer and must not trigger a refetch on every mount.
      if (!force && this.productsLocale === locale) return;
      if (!force && inflightProducts && inflightProductsLocale === locale) return inflightProducts;

      inflightProductsLocale = locale;
      this.productsError = null;
      this.pendingProducts += 1;

      inflightProducts = (async () => {
        try {
          const response = await getProducts(locale);
          this.products = (response?.data ?? []).map((product) => mapProduct(product, this.categorySlugByName));
          this.productsLocale = locale;
          this.linkProductCategories();
          this.persistSnapshot();
        } catch (error) {
          this.fail('products', error);
        } finally {
          this.pendingProducts -= 1;
          inflightProducts = null;
          inflightProductsLocale = null;
        }
      })();

      return inflightProducts;
    },

    // Full catalog; each part is de-duplicated against whatever the Navbar or a
    // previous page already fetched, so a second visitor costs one request.
    load({ force = false } = {}) {
      return Promise.all([this.loadCategories({ force }), this.loadProducts({ force })]);
    },

    retry() {
      return this.load({ force: true });
    },

    // Product detail: GET /products/{slug} + the per-color galleries, in parallel.
    // The catalog list is deliberately NOT requested here — the "You might also
    // like" section asks for it only when it scrolls into view (see ProductView).
    // A colors failure is swallowed (nice-to-have): the product gallery remains.
    async fetchProduct(slug) {
      const { locale } = useLocaleStore();
      const colorsRequest = getProductColors(slug, locale).catch(() => null);

      try {
        const [response, colorsResponse] = await Promise.all([getProduct(slug, locale), colorsRequest]);
        if (!response?.data) {
          const missing = new Error(i18n.global.t('errors.notFound'));
          missing.code = 'NOT_FOUND';
          throw missing;
        }

        return mapProduct(response.data, this.categorySlugByName, colorsResponse?.data ?? []);
      } catch (error) {
        // Degraded mode: an outage must not hide a product we already have in
        // the last-good catalog — show it and let ConnectivityBanner explain.
        // A real 404 always wins (the product is gone).
        if (error?.code !== 'NOT_FOUND') {
          const cached = this.productBySlug(slug);
          if (cached) return cached;
        }
        throw error;
      }
    },
  },
});
