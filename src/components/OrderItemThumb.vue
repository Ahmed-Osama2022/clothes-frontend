<script setup>
import { computed, ref, watch } from 'vue';
import { thumbSrcSet, thumbUrl } from '../utils/image';

// ======= ORDER LINE THUMBNAIL (shared) =======
// The photo snapshotted on an order line at checkout (see OrderItemResource ->
// `image`). Delivery is optimised for both ends:
//
//   * the URL is rewritten to the exact size we render (src/utils/image.js), so
//     a 64px row does not download a 900×1200 original — the remote image host
//     does the resizing, the shop's server is never involved and never resizes
//     anything;
//   * `loading="lazy"` + `decoding="async"` keep long receipts cheap;
//   * explicit width/height on the <img> reserve the box, so lazy images never
//     shift the layout.
//
// Fallback matters here: the API copies the photo URL at checkout, so a product
// deleted later (or an upload removed from /storage) can leave a dead link. A
// broken photo must render as a neutral tile with an icon — never an error, and
// never an empty hole in the receipt.
//
// Props
//   src    snapshot URL from the API (may be null)
//   alt    accessible description (product name)
//   size   'sm' 48×60 (dense rows) | 'md' 64×80 (list) | 'lg' 96×120 |
//          'xl' 160×200 (detail page, 2x-aware)
const props = defineProps({
  src: { type: String, default: '' },
  alt: { type: String, default: '' },
  size: { type: String, default: 'md' },
});

// CSS box + the intrinsic size we request. 4:5 portrait matches the catalog
// photography, so object-cover crops almost nothing.
const VARIANTS = {
  sm: { width: 48, height: 60, box: 'h-[60px] w-12' },
  md: { width: 64, height: 80, box: 'h-20 w-16' },
  lg: { width: 96, height: 120, box: 'h-[120px] w-24' },
  xl: { width: 160, height: 200, box: 'h-[200px] w-40' },
};

const variant = computed(() => VARIANTS[props.size] || VARIANTS.md);

// A dead/removed photo flips this flag; a new src resets it so the same
// component instance can recover (list -> detail navigation).
const broken = ref(false);

watch(
  () => props.src,
  () => {
    broken.value = false;
  },
);

const showImage = computed(() => Boolean(props.src) && !broken.value);

const src = computed(() => thumbUrl(props.src, { width: variant.value.width, height: variant.value.height }));
const srcset = computed(() => thumbSrcSet(props.src, { width: variant.value.width, height: variant.value.height }));
</script>

<template>
  <div
    class="relative shrink-0 overflow-hidden rounded-lg bg-ink-100 ring-1 ring-inset ring-ink-100"
    :class="variant.box"
  >
    <img
      v-if="showImage"
      :src="src"
      :srcset="srcset || undefined"
      :sizes="`${variant.width}px`"
      :alt="alt"
      :width="variant.width"
      :height="variant.height"
      loading="lazy"
      decoding="async"
      class="h-full w-full object-cover"
      @error="broken = true"
    />
    <!-- Neutral placeholder: no photo at checkout, or the file is gone. -->
    <div v-else class="flex h-full w-full items-center justify-center" :aria-label="alt">
      <i class="pi pi-image text-ink-300" :class="size === 'xl' ? 'text-2xl' : 'text-base'" aria-hidden="true"></i>
    </div>
  </div>
</template>
