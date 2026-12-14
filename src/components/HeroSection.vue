<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useBannersStore } from '../stores/banners';
import BannerLink from './BannerLink.vue';

// ======= HERO CAROUSEL =======
// Slides come from GET /banners -> placement "hero" (edited in the Laravel admin
// panel, already localized for ?lang=). Each row is one slide and the API sends
// them in sort_order; HomeView loads the store and refetches on locale change.
// When the slot has no live slides the whole hero is hidden.
//
// The hero only mounts after the async fetch, so it must not use AOS (late
// elements can stay at opacity:0 until the next scroll — see AGENTS.md). The
// scoped `hero-appear` animation below handles the entrance. A failed banner
// request renders the shared ErrorState in HomeView instead of an empty hero.
const { t } = useI18n();
const banners = useBannersStore();

const slides = computed(() => banners.allByPlacement('hero'));
const current = ref(0);

// Keep the index valid when a locale refresh brings fewer slides.
watch(slides, (list) => {
  if (current.value >= list.length) current.value = 0;
});

const slide = computed(() => slides.value[current.value] || null);

const next = () => {
  if (slides.value.length < 2) return;
  current.value = (current.value + 1) % slides.value.length;
};

const prev = () => {
  if (slides.value.length < 2) return;
  current.value = (current.value - 1 + slides.value.length) % slides.value.length;
};

const goTo = (index) => {
  current.value = index;
};

let timer = null;

const stop = () => {
  if (timer) clearInterval(timer);
  timer = null;
};

// Rotation only makes sense for two or more slides, and restarts whenever the
// slide set changes (first load, locale switch).
const start = () => {
  stop();
  if (slides.value.length > 1) timer = setInterval(next, 7000);
};

watch(() => slides.value.length, start);

onMounted(start);
onUnmounted(stop);
</script>

<template>
  <!-- ======= HERO CAROUSEL =======
       - Slides: admin panel -> Banners -> placement "Hero slider"
       - Rotation speed: `setInterval(next, 7000)` in <script setup>
       - Buttons/links come from each slide's ctaLabel/ctaUrl + secondaryCta*
       - Routes live in src/router/index.js -->
  <section v-if="slide" class="hero-appear relative overflow-hidden bg-snow-100 text-center md:text-start">
    <div
      class="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-primary-200/50 blur-3xl"
    ></div>
    <div class="pointer-events-none absolute -bottom-32 -left-32 h-96 w-96 rounded-full bg-ink-100 blur-3xl"></div>

    <div class="relative">
      <div class="relative mx-auto grid max-w-7xl items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:px-8">
        <div class="relative">
          <!-- ======= SLIDE TEXT =======
               Re-keyed per slide -> use Vue <transition>, never data-aos here. -->
          <transition name="slide" mode="out-in">
            <div :key="slide.id ?? current" class="space-y-6">
              <p
                v-if="slide.eyebrow"
                class="inline-flex items-center gap-2 rounded-full bg-primary-50 px-4 py-1.5 text-sm font-semibold text-primary-700 ring-1 ring-primary-200"
              >
                {{ slide.eyebrow }}
                <span class="h-1.5 w-1.5 rounded-full bg-primary-500"></span>
              </p>

              <h1 class="text-5xl font-bold leading-tight text-ink-900 sm:text-6xl">
                {{ slide.title }}
                <span v-if="slide.accent" class="text-primary-500">{{ slide.accent }}</span>
              </h1>

              <p v-if="slide.subtitle" class="max-w-md text-lg text-ink-500">
                {{ slide.subtitle }}
              </p>

              <!-- ======= CTA BUTTONS ======= -->
              <div
                v-if="(slide.ctaLabel && slide.ctaUrl) || (slide.secondaryCtaLabel && slide.secondaryCtaUrl)"
                class="flex flex-wrap items-center justify-center gap-4 pt-2 md:justify-start"
              >
                <BannerLink
                  v-if="slide.ctaLabel && slide.ctaUrl"
                  :to="slide.ctaUrl"
                  class="rounded-md bg-primary-600 px-6 py-3 text-sm font-semibold text-white shadow-md shadow-primary-600/20 transition duration-200 hover:-translate-y-0.5 hover:bg-primary-700 active:scale-90"
                >
                  {{ slide.ctaLabel }}
                </BannerLink>
                <BannerLink
                  v-if="slide.secondaryCtaLabel && slide.secondaryCtaUrl"
                  :to="slide.secondaryCtaUrl"
                  class="rounded-md border border-ink-200 bg-white px-6 py-3 text-sm font-semibold text-ink-700 transition duration-200 hover:-translate-y-0.5 hover:border-primary-400 hover:text-primary-600 active:scale-90"
                >
                  {{ slide.secondaryCtaLabel }}
                </BannerLink>
              </div>
            </div>
          </transition>

          <!-- ======= CAROUSEL CONTROLS ======= -->
          <div v-if="slides.length > 1" class="mt-10 flex items-center justify-center gap-3 md:justify-start">
            <button
              type="button"
              :aria-label="t('hero.previousSlide')"
              class="flex h-10 w-10 items-center justify-center rounded-full border border-ink-200 bg-white text-ink-600 transition duration-200 hover:border-primary-400 hover:text-primary-600 active:scale-90"
              @click="prev"
            >
              <svg class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path
                  fill-rule="evenodd"
                  d="M12.79 5.23a.75.75 0 0 1-.02 1.06L8.832 10l3.938 3.71a.75.75 0 1 1-1.04 1.08l-4.5-4.25a.75.75 0 0 1 0-1.08l4.5-4.25a.75.75 0 0 1 1.06.02Z"
                  clip-rule="evenodd"
                />
              </svg>
            </button>
            <button
              type="button"
              :aria-label="t('hero.nextSlide')"
              class="flex h-10 w-10 items-center justify-center rounded-full border border-ink-200 bg-white text-ink-600 transition duration-200 hover:border-primary-400 hover:text-primary-600 active:scale-90"
              @click="next"
            >
              <svg class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path
                  fill-rule="evenodd"
                  d="M7.21 14.77a.75.75 0 0 1 .02-1.06L11.168 10 7.23 6.29a.75.75 0 1 1 1.04-1.08l4.5 4.25a.75.75 0 0 1 0 1.08l-4.5 4.25a.75.75 0 0 1-1.06-.02Z"
                  clip-rule="evenodd"
                />
              </svg>
            </button>

            <div class="flex items-center gap-2">
              <button
                v-for="(dot, index) in slides"
                :key="dot.id ?? index"
                type="button"
                :aria-label="t('hero.goToSlide', { n: index + 1 })"
                class="h-2 rounded-full transition-all duration-200 active:scale-90"
                :class="index === current ? 'w-8 bg-primary-500' : 'w-2 bg-ink-200 hover:bg-ink-300'"
                @click="goTo(index)"
              ></button>
            </div>
          </div>
        </div>

        <!-- ======= HERO IMAGE CARD (desktop only) ======= -->
        <div v-if="slide.image" class="relative hidden lg:block">
          <div
            class="relative mx-auto aspect-[4/5] max-w-md overflow-hidden rounded-3xl bg-gradient-to-br from-primary-100 via-snow-100 to-ink-100 shadow-xl shadow-ink-900/5"
          >
            <!-- The image AND its overlay cards fade together, so a slide change
                 can never show one slide's photo under another slide's labels. -->
            <transition name="img-fade" mode="out-in">
              <div :key="slide.id ?? current" class="absolute inset-0">
                <img
                  :src="slide.image"
                  :alt="slide.tag || slide.title"
                  class="absolute inset-0 h-full w-full object-cover"
                />
                <div
                  class="absolute inset-0 bg-gradient-to-t from-ink-900/40 via-transparent to-transparent"
                ></div>

                <div
                  v-if="slide.tag || slide.priceLabel"
                  class="absolute bottom-4 left-4 right-4 rounded-2xl bg-white/90 p-5 shadow-lg backdrop-blur"
                >
                  <p v-if="slide.tag" class="text-xs font-semibold uppercase tracking-wide text-primary-500">
                    {{ slide.tag }}
                  </p>
                  <p v-if="slide.priceLabel" class="mt-1 text-lg font-bold text-ink-900">
                    {{ slide.priceLabel }}
                  </p>
                </div>

                <div
                  v-if="slide.discountLabel"
                  class="absolute -right-4 top-8 animate-float rounded-2xl bg-white/90 px-4 py-3 shadow-lg backdrop-blur"
                >
                  <p class="text-sm font-semibold text-ink-900">-{{ slide.discountLabel }}</p>
                </div>

                <div
                  v-if="slide.pill"
                  class="absolute -left-4 bottom-24 animate-float-delayed rounded-2xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg"
                >
                  {{ slide.pill }}
                </div>
              </div>
            </transition>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* Hero mounts after GET /banners -> CSS entrance, never AOS. */
.hero-appear {
  animation: hero-in 500ms ease both;
}

@keyframes hero-in {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.slide-enter-active,
.slide-leave-active {
  transition:
    opacity 0.5s ease,
    transform 0.5s ease;
}

.slide-enter-from {
  opacity: 0;
  transform: translateX(24px);
}

.slide-leave-to {
  opacity: 0;
  transform: translateX(-24px);
}

.img-fade-enter-active,
.img-fade-leave-active {
  transition: opacity 0.5s ease;
}

.img-fade-enter-from,
.img-fade-leave-to {
  opacity: 0;
}
</style>
