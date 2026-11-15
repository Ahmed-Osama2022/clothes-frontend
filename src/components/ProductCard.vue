<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { variantSummary } from '../stores/catalog';
import { useCartStore } from '../stores/cart';
import { useToastStore } from '../stores/toast';
import { useMoney } from '../utils/money';

// ======= REUSABLE PRODUCT CARD =======
// Used by: Home (Best Sellers), Shop, Category, Product related grid.
// Props:
//   product: normalized product from stores/catalog.js (API shape).
//   badge:   optional small label shown top-left (e.g. 'Best Seller').
// Behaviour: the whole card opens /product/:slug (API binding is by slug); the
// overlay button quick-adds the first in-stock variant (size/color) to the cart.
const { t } = useI18n();
const props = defineProps({
  product: { type: Object, required: true },
  badge: { type: String, default: '' },
});

const router = useRouter();
const cart = useCartStore();
const toast = useToastStore();
// Currency label comes from the locale files (`currency.amount`).
const { money } = useMoney();

// Sold out = the product exists but no variant can be bought.
const stock = computed(() => variantSummary(props.product));

const openProduct = () => router.push({ name: 'product', params: { slug: props.product.slug } });

const addToCart = () => {
  // Quick-add needs a concrete size+color variant; pick the first one in stock.
  const variant = props.product.variants?.find((item) => item.available);
  if (!variant) {
    toast.error(t('product.variantOutOfStock'));
    return;
  }
  // `cart.add` returns the units actually added — 0 means the cart already holds
  // every available unit, so no success toast.
  const added = cart.add(props.product, variant, 1);
  if (!added) {
    toast.error(t('product.cartFull'));
    return;
  }
  toast.success(
    t('product.addedToCartWithVariant', {
      name: props.product.name,
      size: variant.size,
      color: variant.color,
    }),
  );
};
</script>

<template>
  <!-- ======= PRODUCT CARD ======= -->
  <article
    role="link"
    tabindex="0"
    class="group flex cursor-pointer flex-col overflow-hidden rounded-2xl bg-white shadow-sm transition duration-200 hover:-translate-y-1 hover:shadow-lg"
    @click="openProduct"
    @keydown.enter="openProduct"
  >
    <div class="relative overflow-hidden">
      <img
        :src="product.image"
        :alt="product.name"
        loading="lazy"
        class="aspect-[4/3] w-full object-cover transition-transform duration-500 group-hover:scale-105 md:aspect-[4/5]"
        :class="stock.soldOut ? 'opacity-60 grayscale' : ''"
      />
      <span
        v-if="badge"
        class="absolute left-4 top-4 rounded-full bg-primary-600 px-3 py-1 text-xs font-semibold text-white"
      >
        {{ badge }}
      </span>
      <!-- Sold-out products keep the card clickable (the detail page explains
           the sizes) but the quick-add overlay is disabled. -->
      <span
        v-if="stock.soldOut"
        class="absolute right-4 top-4 rounded-full bg-ink-900/85 px-3 py-1 text-xs font-semibold text-white"
      >
        {{ t('product.soldOut') }}
      </span>
      <button
        type="button"
        :aria-label="t('product.addToCart')"
        :disabled="stock.soldOut"
        class="absolute inset-x-4 bottom-4 flex items-center justify-center gap-2 translate-y-12 rounded-lg bg-ink-900/90 py-2.5 text-sm font-semibold text-white opacity-0 transition-all duration-200 hover:bg-primary-600 group-hover:translate-y-0 group-hover:opacity-100 active:scale-90 disabled:cursor-not-allowed disabled:bg-ink-400"
        @click.stop="addToCart"
      >
        <i class="pi pi-cart-plus" aria-hidden="true"></i>
        {{ t('product.addToCart') }}
      </button>
    </div>
    <div class="flex flex-1 flex-col p-4">
      <h3 class="font-semibold text-ink-900">{{ product.name }}</h3>
      <p class="mt-auto pt-1 text-sm font-bold text-primary-600">{{ money(product.price) }}</p>
    </div>
  </article>
</template>
