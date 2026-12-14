import { defineStore } from 'pinia';
import { getBanners } from '../api/banners';
import { useLocaleStore } from './locale';

// ======= BANNERS STORE (GET /banners) =======
// Marketing copy is CMS data now: the shop admin creates and schedules banners
// in the Laravel panel, and the home page renders whatever the API returns for
// the current language.
//
// Normalized banner:
//   { id, placement, eyebrow, title, subtitle, ctaLabel, ctaUrl, image,
//     endsAt }
//
// `placement` is the slot: "announcement" (slim top strip) or "promo" (promo
// panel with a countdown to `endsAt`). `byPlacement(slot)` returns the first
// matching row, which is how each component asks for "its" banner.
//
// Deliberately NO sessionStorage mirror (unlike the catalog): a campaign can be
// paused or rescheduled in the panel at any moment, so showing a saved banner
// could advertise an offer that no longer exists. A failed request simply
// renders no banner — the rest of the page is unaffected.
const text = (value) => (typeof value === 'string' ? value.trim() : '');

const mapBanner = (banner) => ({
  id: Number(banner?.id),
  placement: text(banner?.placement),
  eyebrow: text(banner?.eyebrow) || null,
  title: text(banner?.title),
  subtitle: text(banner?.subtitle) || null,
  ctaLabel: text(banner?.ctaLabel) || null,
  ctaUrl: text(banner?.ctaUrl) || null,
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
    // First live banner for a slot, or null when that slot has none.
    byPlacement: (state) => (placement) => state.items.find((banner) => banner.placement === placement) ?? null,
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
