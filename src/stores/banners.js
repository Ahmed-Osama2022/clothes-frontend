import { defineStore } from 'pinia';
import { getBanners } from '../api/banners';
import { useLocaleStore } from './locale';

// ======= BANNERS STORE (GET /banners) =======
// Marketing copy is CMS data now: the shop admin creates and schedules banners
// in the Laravel panel, and the home page renders whatever the API returns for
// the current language.
//
// Normalized banner:
//   { id, placement, eyebrow, title, accent, subtitle, tag, priceLabel,
//     discountLabel, pill, ctaLabel, ctaUrl, secondaryCtaLabel,
//     secondaryCtaUrl, image, endsAt }
//
// `placement` is the slot: "announcement" (slim top strip), "promo" (promo panel
// with a countdown to `endsAt`) or "hero" (carousel slide). `byPlacement(slot)`
// returns the first matching row (strip/promo); `allByPlacement(slot)` returns
// every row in API order (hero needs multiple slides).
//
// Deliberately NO sessionStorage mirror (unlike the catalog): a campaign can be
// paused or rescheduled in the panel at any moment, so showing a saved banner
// could advertise an offer that no longer exists. A failed request therefore
// clears `items` and records `error`: the strip/panel stay hidden and the promo
// slot renders the shared fallback ErrorState (amber + retry when offline).
const text = (value) => (typeof value === 'string' ? value.trim() : '');

const mapBanner = (banner) => ({
  id: Number(banner?.id),
  placement: text(banner?.placement),
  eyebrow: text(banner?.eyebrow) || null,
  title: text(banner?.title),
  // Hero-only extras (null on the strip and the promo panel).
  accent: text(banner?.accent) || null,
  subtitle: text(banner?.subtitle) || null,
  tag: text(banner?.tag) || null,
  priceLabel: text(banner?.priceLabel) || null,
  discountLabel: text(banner?.discountLabel) || null,
  pill: text(banner?.pill) || null,
  ctaLabel: text(banner?.ctaLabel) || null,
  ctaUrl: text(banner?.ctaUrl) || null,
  secondaryCtaLabel: text(banner?.secondaryCtaLabel) || null,
  secondaryCtaUrl: text(banner?.secondaryCtaUrl) || null,
  image: text(banner?.image) || null,
  endsAt: banner?.endsAt || null,
});

export const useBannersStore = defineStore('banners', {
  state: () => ({
    items: [],
    // Locale of the copy currently in `items` (null = nothing loaded yet).
    locale: null,
    loading: false,
    error: null,
  }),
  getters: {
    hasData: (state) => state.items.length > 0,
    // Error taxonomy from src/api/client.js: OFFLINE/SERVER = the shop cannot
    // be reached right now -> amber "temporarily unavailable" + auto-retry.
    isUnavailable: (state) => ['OFFLINE', 'SERVER'].includes(state.error?.code),
    // First live banner for a slot, or null when that slot has none.
    byPlacement: (state) => (placement) => state.items.find((banner) => banner.placement === placement) ?? null,
    // Every live banner for a slot, in API order (hero slides).
    allByPlacement: (state) => (placement) =>
      state.items.filter((banner) => banner.placement === placement),
  },
  actions: {
    async load({ force = false } = {}) {
      const { locale } = useLocaleStore();

      if (!force && this.locale === locale && this.hasData) return;

      // Locale changed: drop the old copy instead of mixing languages.
      if (this.locale !== locale) this.items = [];

      this.loading = true;
      this.error = null;

      try {
        const response = await getBanners(locale);
        this.items = (response?.data ?? []).map(mapBanner).filter((banner) => banner.title && banner.placement);
        this.locale = locale;
      } catch (error) {
        // Decorative content: hide the banner rather than block the page.
        this.items = [];
        this.error = error;
      } finally {
        this.loading = false;
      }
    },

    retry() {
      return this.load({ force: true });
    },
  },
});
