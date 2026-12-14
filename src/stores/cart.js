import { defineStore } from 'pinia';

// ======= SHOPPING CART STORE =======
// Holds cart items in memory + mirrors them to localStorage ('cart_key').
// A line is keyed by the API **variant id** (size + color combination), so the
// same product in two sizes/colors stays two separate lines.
//
// Line snapshot (what the UI renders, exactly like a DB row):
//   { variantId, productId, slug, name, price, image, colorKey, size, color,
//     colorHex, sku, qty, maxQty, available }
//
// `image` is the photo of the CHOSEN colour, not the product's first photo: the
// cart, the checkout summary and the order receipt must show what was actually
// picked (see colorImageOf below).
//
// `maxQty` is the stock snapshot taken when the line was added. It is refreshed
// by `syncProduct()` whenever the product detail page loads fresh variants, so a
// line can never promise more units than the API currently has.
// `available` flips to false when the variant is gone or sold out — the drawer
// shows it and checkout refuses until the shopper removes it.
//
// Usage:
//   cart.add(product, variant, qty)   // returns the units actually added (0 = full)
//   cart.setQty(line, qty)            // 0 removes; clamped to `maxQty` (stock)
//   cart.remove(line)
//   cart.qtyOf(variantId)             // units of that variant already in the cart
//   cart.roomFor(variant)             // how many more units can be added
//   cart.syncProduct(product)         // re-clamp persisted lines to fresh stock
const STORAGE_KEY = 'cart_key';

// `maxQty` may be missing on very old lines; treat those as "unknown but 1".
const stockOf = (line) => Math.max(0, Number(line?.maxQty ?? line?.qty ?? 1));

// Lines from the pre-API cart had no `variantId`; they cannot be mapped to a
// real variant, so they are dropped on load instead of breaking checkout.
const isValidLine = (item) => item && item.variantId && Number.isFinite(Number(item.qty));

const normalizeLine = (item) => ({
  ...item,
  qty: Math.max(1, Number(item.qty)),
  maxQty: stockOf(item),
  // Lines stored before the `available` flag existed are treated as available;
  // `syncProduct()` corrects them on the next product visit.
  available: item.available !== false,
});

const loadInitial = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(isValidLine).map(normalizeLine) : [];
  } catch {
    return [];
  }
};

const lineKey = (line) => String(line.variantId ?? `${line.productId}__${line.size}__${line.color}`);

// ======= PHOTO OF THE CHOSEN COLOUR =======
// The catalog keeps photos per color (`product.colorGroups[]`, built from the
// variant rows by GET /products/{slug}/colors) and the product-level gallery.
// A cart line is keyed by variant, and the variant carries `colorKey` (the
// gallery key of its color), so the line can show exactly the swatch the
// shopper picked instead of the product's first photo.
//
// Fallback order: color gallery → product photo. That covers a color with no
// photos yet and every line persisted before this rule existed.
const colorImageOf = (product, variant) => {
  const groups = product?.colorGroups ?? [];
  if (groups.length && (variant?.colorKey || variant?.color)) {
    const group =
      groups.find((entry) => entry.key && entry.key === variant.colorKey) ??
      groups.find(
        (entry) => entry.name && variant.color && entry.name.trim().toLowerCase() === variant.color.trim().toLowerCase(),
      );

    if (group?.images?.length) return group.images[0];
  }

  return product?.image ?? '';
};

export const useCartStore = defineStore('cart', {
  state: () => ({
    items: loadInitial(),
  }),
  getters: {
    count: (state) => state.items.reduce((sum, item) => sum + (item.available === false ? 0 : item.qty), 0),
    total: (state) =>
      state.items.reduce((sum, item) => sum + (item.available === false ? 0 : item.price * item.qty), 0),
    isEmpty: (state) => state.items.length === 0,
    // True when a persisted line can no longer be bought; checkout must stop.
    hasUnavailable: (state) => state.items.some((item) => item.available === false),
    // Units of one variant currently in the cart (drives the max-in-cart rules).
    qtyOf: (state) => (variantId) =>
      state.items.find((item) => String(item.variantId) === String(variantId))?.qty ?? 0,
  },
  actions: {
    // How many more units of `variant` the cart can take right now.
    roomFor(variant) {
      if (!variant?.id || !variant.available) return 0;
      const stock = Math.max(0, Number(variant.quantity ?? 0));
      return Math.max(0, stock - this.qtyOf(variant.id));
    },

    // Returns the units actually added: 0 means "already at max stock" or the
    // variant is unavailable, so callers must not show a success message.
    add(product, variant, qty = 1) {
      if (!variant?.id || !variant.available) return 0;
      const stock = Math.max(0, Number(variant.quantity ?? 0));
      const key = String(variant.id);
      const existing = this.items.find((item) => lineKey(item) === key);
      const room = Math.max(0, stock - (existing?.qty ?? 0));
      if (room === 0) return 0;

      const added = Math.min(Math.max(1, Number(qty) || 1), room);
      // Resolve once: the photo follows the picked color, never the first one.
      const image = colorImageOf(product, variant);

      if (existing) {
        // Merge into the existing line and refresh its stock/price snapshot.
        existing.qty += added;
        existing.maxQty = stock;
        existing.available = true;
        existing.price = Number(variant.price ?? product.price);
        existing.image = image;
        existing.colorKey = variant.colorKey || existing.colorKey || '';
      } else {
        this.items.push({
          variantId: variant.id,
          productId: product.id,
          slug: product.slug,
          name: product.name,
          price: Number(variant.price ?? product.price),
          image,
          // Kept so a later `syncProduct()` can re-resolve the photo without
          // matching localized color names.
          colorKey: variant.colorKey || '',
          size: variant.size,
          color: variant.color,
          colorHex: variant.colorHex,
          sku: variant.sku,
          qty: added,
          maxQty: stock,
          available: true,
        });
      }
      this.persist();
      return added;
    },
    setQty(line, qty) {
      const key = lineKey(line);
      const existing = this.items.find((item) => lineKey(item) === key);
      if (!existing) return;
      if (qty <= 0) {
        this.remove(line);
        return;
      }
      existing.qty = Math.min(qty, Math.max(stockOf(existing), 1));
      this.persist();
    },
    remove(line) {
      const key = lineKey(line);
      this.items = this.items.filter((item) => lineKey(item) !== key);
      this.persist();
    },
    clear() {
      this.items = [];
      this.persist();
    },
    // ======= RE-VALIDATE PERSISTED LINES =======
    // `localStorage['cart_key']` stores a snapshot, so live stock/price can move
    // under it. The product detail refetches variants on every visit; this keeps
    // the matching cart lines honest (stock cap, price, sold-out flag).
    // Lines for *other* products are left alone until their own page is visited —
    // the real guarantee is order-time validation on the server.
    // TODO(api): POST /orders must re-check stock and answer 409 when short.
    syncProduct(product) {
      if (!product?.variants?.length) return;
      const byId = new Map(product.variants.map((variant) => [String(variant.id), variant]));
      let changed = false;

      this.items = this.items.map((line) => {
        const variant = byId.get(String(line.variantId));
        if (!variant) return line;

        const stock = Math.max(0, Number(variant.quantity ?? 0));
        const available = variant.available && stock > 0;
        // A sold-out line keeps 1 unit so the shopper still sees it (and can
        // remove it) — its qty/total stop counting until it comes back.
        const qty = Math.min(line.qty, Math.max(stock, 1));
        const price = Number(variant.price ?? product.price);
        // Lines added before the per-color rule (or whose gallery was edited)
        // pick up the right photo here, on the next product visit.
        const image = colorImageOf(product, variant) || line.image;
        const colorKey = variant.colorKey || line.colorKey || '';

        if (
          qty === line.qty &&
          price === line.price &&
          stock === line.maxQty &&
          available === line.available &&
          image === line.image &&
          colorKey === (line.colorKey || '')
        ) {
          return line;
        }

        changed = true;
        return { ...line, qty, price, maxQty: stock, available, image, colorKey };
      });

      if (changed) this.persist();
    },
    persist() {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.items));
    },
  },
});
