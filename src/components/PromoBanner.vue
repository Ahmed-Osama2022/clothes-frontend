<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useBannersStore } from '../stores/banners';
import BannerLink from './BannerLink.vue';
import ErrorState from './ErrorState.vue';

// ======= PROMO SPLIT-BANNER + COUNTDOWN (home) =======
// Copy comes from GET /banners -> placement "promo" (edited in the Laravel admin
// panel, already localized for ?lang=). Optional fields: eyebrow pill, subtitle,
// image and countdown target. `endsAt` is an ISO 8601 timestamp from the API and
// drives the live countdown; without it the panel renders without a timer.
//
// States:
//   * loading / no live row -> nothing renders (decorative content never jumps)
//   * API unreachable      -> shared amber ErrorState + retry (auto-retries when
//                             offline/5xx), never a cached or fake banner
//   * live row             -> the promo panel below
//
// The section only exists AFTER the async fetch resolves, so it must not use
// AOS (late-mounted AOS elements can stay at opacity:0 until the next scroll —
// see AGENTS.md). The scoped <Transition> below handles the entrance.
const { t } = useI18n();
const banners = useBannersStore();
const banner = computed(() => banners.byPlacement('promo'));

const now = ref(Date.now());
// Tick only on the client (onMounted doesn't run during SSR) and stop on unmount.
let timer = null;
onMounted(() => {
  timer = setInterval(() => {
    now.value = Date.now();
  }, 1000);
});
onUnmounted(() => clearInterval(timer));

const timeLeft = computed(() => {
  if (!banner.value?.endsAt) return 0;
  return Math.max(0, new Date(banner.value.endsAt).getTime() - now.value);
});

// The countdown only makes sense for a future end date; an ended campaign is
// already hidden by the API on the next load, so hide the timer immediately.
const showCountdown = computed(() => Boolean(banner.value?.endsAt) && timeLeft.value > 0);

const units = computed(() => {
  const total = Math.floor(timeLeft.value / 1000);
  return [
    { labelKey: 'promo.days', value: Math.floor(total / 86400) },
    { labelKey: 'promo.hours', value: Math.floor((total % 86400) / 3600) },
    { labelKey: 'promo.minutes', value: Math.floor((total % 3600) / 60) },
    { labelKey: 'promo.seconds', value: total % 60 },
  ];
});
</script>

<template>
  <!-- ======= PROMO BANNER + COUNTDOWN =======
       Edit copy, dates and the image in the admin panel (Banners -> Promo
       panel). When the slot has no live banner, the section is hidden.
       Image is optional: without it the panel uses the purple gradient. -->

  <!-- ======= BACKEND UNAVAILABLE =======
       Default shared store fallback (ErrorState): amber when offline/5xx with
       an auto-retry countdown, rose for other errors. Retry re-runs
       GET /banners; `banners.retry()` is in stores/banners.js. -->
  <ErrorState
    v-if="banners.error && !banner"
    :message="banners.error.message"
    :offline="banners.isUnavailable"
    :auto-retry="banners.isUnavailable ? 15 : 0"
    compact
    @retry="banners.retry()"
  />

  <Transition appear name="promo">
    <section
      v-if="banner"
      class="relative overflow-hidden"
      :class="banner.image ? '' : 'bg-gradient-to-r from-primary-600 via-primary-500 to-primary-600'"
    >
      <img
        v-if="banner.image"
        :src="banner.image"
        :alt="banner.title"
        class="absolute inset-0 h-full w-full object-cover"
      />
      <div v-if="banner.image" class="absolute inset-0 bg-ink-950/65"></div>

      <div
        class="relative mx-auto flex max-w-7xl flex-col items-center gap-8 px-4 py-20 text-center text-white sm:px-6 lg:px-8 md:py-24"
      >
        <p
          v-if="banner.eyebrow"
          class="rounded-full bg-primary-600 px-4 py-1.5 text-sm font-semibold uppercase tracking-wide"
        >
          {{ banner.eyebrow }}
        </p>
        <h2 class="text-4xl font-bold sm:text-5xl">{{ banner.title }}</h2>
        <p v-if="banner.subtitle" class="max-w-xl text-lg text-snow-100/90">
          {{ banner.subtitle }}
        </p>

        <!-- ======= COUNTDOWN =======
             Data: `banner.endsAt` from GET /banners. Hidden when the API
             returns no end date or the deadline has passed. -->
        <div v-if="showCountdown" class="flex items-center gap-3 sm:gap-4">
          <div
            v-for="unit in units"
            :key="unit.labelKey"
            class="min-w-16 rounded-xl bg-white/10 px-4 py-3 backdrop-blur-sm"
          >
            <p class="text-2xl font-bold tabular-nums sm:text-3xl">
              {{ String(unit.value).padStart(2, '0') }}
            </p>
            <p class="mt-1 text-xs uppercase tracking-wide text-snow-100/80">
              {{ t(unit.labelKey) }}
            </p>
          </div>
        </div>

        <BannerLink
          v-if="banner.ctaLabel && banner.ctaUrl"
          :to="banner.ctaUrl"
          class="mt-2 inline-flex items-center gap-2 rounded-lg bg-primary-600 px-8 py-3 text-sm font-semibold text-white shadow-lg shadow-primary-600/30 transition duration-200 hover:bg-primary-700 active:scale-90"
        >
          {{ banner.ctaLabel }}
          <i class="pi pi-arrow-right rtl:rotate-180" aria-hidden="true"></i>
        </BannerLink>
      </div>
    </section>
  </Transition>
</template>

<style scoped>
/* Transient block (mounts after GET /banners) -> Vue transition, never AOS. */
.promo-enter-active,
.promo-leave-active {
  transition:
    opacity 450ms ease,
    transform 450ms ease;
}

.promo-enter-from,
.promo-leave-to {
  opacity: 0;
  transform: translateY(16px);
}
</style>
