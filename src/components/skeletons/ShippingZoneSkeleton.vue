<script setup>
import SkeletonBlock from './SkeletonBlock.vue';

// ======= DELIVERY ZONE SKELETON =======
// Mirrors the radio-card list rendered in CheckoutView while
// GET /shipping-zones is in flight: a radio circle, the zone name, the
// free-delivery hint and the fee on the right. Three rows is the seeded size,
// so the delivery card does not jump when the real zones arrive.
</script>

<template>
  <!-- role/status + aria-live: screen readers hear that options are loading. -->
  <div role="status" aria-live="polite" class="space-y-2.5">
    <div v-for="n in 3" :key="n" class="flex items-center gap-3 rounded-xl border border-ink-100 p-3.5">
      <SkeletonBlock circle class="h-4 w-4 shrink-0" />
      <div class="flex-1 space-y-2">
        <SkeletonBlock class="h-3.5 w-2/5" />
        <SkeletonBlock class="h-3 w-1/4" />
      </div>
      <SkeletonBlock class="h-4 w-16 shrink-0" />
    </div>
  </div>
</template>
