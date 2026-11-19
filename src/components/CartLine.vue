<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useCartStore } from '../stores/cart';
import { useMoney } from '../utils/money';

// ======= CART LINE (shared: Navbar drawer + Checkout) =======
// One cart row: photo, name, chosen size/color, line price, stock warning and a
// quantity stepper. It owns its own mutations through the cart store, so every
// place that lists the cart behaves the same way (no duplicated markup).
//
// Props
//   item   cart line from src/stores/cart.js
//   dense  compact spacing/typography for the checkout page (default: drawer)
const props = defineProps({
  item: { type: Object, required: true },
  dense: { type: Boolean, default: false },
});

const { t } = useI18n();
const cart = useCartStore();
const { money } = useMoney();

const setQty = (delta) => cart.setQty(props.item, props.item.qty + delta);

// The plus button is disabled at the stock cap, so it can't silently no-op.
const atStockCap = computed(() => props.item.qty >= Math.max(Number(props.item.maxQty ?? props.item.qty), 1));
</script>

<template>
  <!-- ======= CART ROW =======
       Lines are keyed by variantId (see src/stores/cart.js), so the same product
       in two sizes/colors stays two rows. `available === false` means the stock
       snapshot went stale (sold out / deactivated) — the row says so and the
       checkout refuses to submit until it is removed. -->
  <li class="flex gap-3.5" :class="dense ? 'py-3' : 'p-4'">
    <img
      :src="item.image"
      :alt="item.name"
      class="shrink-0 rounded-lg object-cover"
      :class="dense ? 'h-16 w-12' : 'h-20 w-16'"
    />
    <div class="flex-1 min-w-0">
      <div class="flex items-start justify-between gap-2">
        <p class="truncate font-semibold text-ink-900" :class="dense ? 'text-sm' : 'text-base'">
          {{ item.name }}
        </p>
        <button
          type="button"
          :aria-label="t('nav.removeItem')"
          class="shrink-0 rounded-md p-0.5 text-ink-400 transition duration-200 hover:text-rose-500 active:scale-90"
          @click="cart.remove(item)"
        >
          <i class="pi pi-times text-sm" aria-hidden="true"></i>
        </button>
      </div>

      <p
        v-if="item.size"
        class="mt-1 flex items-center gap-1.5 font-medium text-ink-500"
        :class="dense ? 'text-xs' : 'text-sm'"
      >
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

      <p class="mt-1 font-semibold text-primary-600" :class="dense ? 'text-sm' : 'text-base'">
        {{ money(item.price * item.qty) }}
      </p>

      <!-- A persisted line can go stale: stock changed or the variant was
           deactivated after it was added. -->
      <p
        v-if="item.available === false"
        class="mt-1 flex items-center gap-1 font-medium text-rose-500"
        :class="dense ? 'text-xs' : 'text-sm'"
      >
        <i class="pi pi-exclamation-circle" aria-hidden="true"></i>
        {{ t('nav.unavailableLine') }}
      </p>

      <div class="mt-2 flex items-center gap-2">
        <button
          type="button"
          :aria-label="t('nav.decreaseQty')"
          class="rounded-md bg-ink-100 text-ink-600 transition duration-200 hover:bg-ink-200 active:scale-90"
          :class="dense ? 'p-1.5' : 'p-1.5 md:p-2.5'"
          @click="setQty(-1)"
        >
          <i class="pi pi-minus" :class="dense ? 'text-xs' : 'text-sm md:text-lg'" aria-hidden="true"></i>
        </button>
        <span
          class="text-center font-semibold text-ink-900"
          :class="dense ? 'w-7 text-sm' : 'w-8 text-base md:w-9 md:text-lg'"
        >
          {{ item.qty }}
        </span>
        <button
          type="button"
          :aria-label="t('nav.increaseQty')"
          :disabled="atStockCap"
          class="rounded-md bg-ink-100 text-ink-600 transition duration-200 hover:bg-ink-200 active:scale-90 disabled:cursor-not-allowed disabled:opacity-40"
          :class="dense ? 'p-1.5' : 'p-1.5 md:p-2.5'"
          @click="setQty(1)"
        >
          <i class="pi pi-plus" :class="dense ? 'text-xs' : 'text-sm md:text-lg'" aria-hidden="true"></i>
        </button>
      </div>
    </div>
  </li>
</template>
