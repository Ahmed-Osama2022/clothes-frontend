<script setup>
import { computed } from 'vue';
import { useBannersStore } from '../stores/banners';
import BannerLink from './BannerLink.vue';

// ======= ANNOUNCEMENT STRIP (home) =======
// Copy comes from GET /banners -> placement "announcement" (edited in the
// Laravel admin panel, already localized for ?lang=). HomeView loads the store;
// when the slot has no live banner, nothing renders and the layout closes up.
// On a failed request the store drops every banner (no stale campaign), so this
// strip stays hidden — the promo slot below shows the shared fallback error.
//
// The strip only exists AFTER the async fetch resolves, so it must not use AOS
// (AOS would hold a late-mounted element at opacity:0 until the next scroll —
// see AGENTS.md). The scoped <Transition> below is the entrance animation.
const banners = useBannersStore();
const banner = computed(() => banners.byPlacement('announcement'));
</script>

<template>
  <!-- ======= ANNOUNCEMENT STRIP =======
       Text + CTA come from the admin panel (Banners -> placement
       "announcement"). The link can be an internal route or an external URL —
       BannerLink picks the right element. -->
  <Transition appear name="banner">
    <div v-if="banner" class="bg-gradient-to-r from-primary-600 via-primary-500 to-primary-600 text-white">
      <div
        class="mx-auto flex max-w-7xl items-center justify-center gap-2 px-4 py-2.5 text-center sm:px-6 lg:px-8"
      >
        <p class="text-sm font-medium">
          {{ banner.title }}
        </p>
        <BannerLink
          v-if="banner.ctaLabel && banner.ctaUrl"
          :to="banner.ctaUrl"
          class="text-sm font-semibold underline underline-offset-2 transition hover:text-primary-100"
        >
          {{ banner.ctaLabel }}
        </BannerLink>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
/* Transient block (mounts after GET /banners) -> Vue transition, never AOS. */
.banner-enter-active,
.banner-leave-active {
  transition:
    opacity 300ms ease,
    transform 300ms ease;
}

.banner-enter-from,
.banner-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}
</style>
