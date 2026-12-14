<script setup>
import { computed, onMounted, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useCatalogStore } from '../stores/catalog';
import { useBannersStore } from '../stores/banners';
import AnnouncementBanner from '../components/AnnouncementBanner.vue';
import HeroSection from '../components/HeroSection.vue';
import FeaturedCategories from '../components/FeaturedCategories.vue';
import BestSellers from '../components/BestSellers.vue';
import PromoBanner from '../components/PromoBanner.vue';
import Testimonials from '../components/Testimonials.vue';
import ErrorState from '../components/ErrorState.vue';

// ======= HOME PAGE LANDING =======
// Kicks off the API load (GET /categories + /products, cached per locale) and the
// marketing content (GET /banners -> announcement strip, promo panel and hero
// slides). Testimonials remain editorial content from src/data/site.js (no API
// endpoint yet). Banners refetch when the language changes; the store ignores
// no-op calls.
const { locale } = useI18n();
const catalog = useCatalogStore();
const banners = useBannersStore();

// ======= OUTAGE HANDLING =======
// Both stores fail against the same API, so only ONE fallback block is shown:
//   * catalog down            -> the catalog block (below the hero) covers it
//   * banners down, catalog OK -> the banner block (hero position) covers it
// Retrying either block re-runs both requests, so a recovered connection brings
// the whole page back in one click.
const catalogFailed = computed(() => Boolean(catalog.error) && !catalog.hasData);
const bannerFailed = computed(() => Boolean(banners.error) && !banners.hasData && !catalogFailed.value);

const retryHome = () => {
  catalog.retry();
  banners.retry();
};

onMounted(() => {
  catalog.load();
  banners.load();
});

watch(locale, () => banners.load());
</script>

<template>
  <!-- ======= HOME PAGE =======
       Section order matches the design: announcement, hero, categories,
       best sellers, promo countdown, testimonials.
       Banner/hero slides come from GET /banners. When that request fails the
       hero has no slides, so the shared ErrorState (amber, retry + auto-retry)
       takes its place — never a stale or invented slide. If the catalog is
       also down, its block below already explains the same outage. -->
  <main>
    <AnnouncementBanner />

    <ErrorState
      v-if="bannerFailed"
      :message="banners.error.message"
      :offline="banners.isUnavailable"
      :auto-retry="banners.isUnavailable ? 15 : 0"
      compact
      @retry="retryHome"
    />

    <HeroSection />

    <ErrorState
      v-if="catalogFailed"
      :message="catalog.error.message"
      :offline="catalog.isUnavailable"
      :auto-retry="catalog.isUnavailable ? 15 : 0"
      compact
      @retry="retryHome"
    />

    <template v-else>
      <FeaturedCategories />
      <BestSellers />
    </template>

    <PromoBanner />
    <Testimonials />
  </main>
</template>
