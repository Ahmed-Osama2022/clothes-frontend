import api from './client';

// ======= STOREFRONT BANNERS ENDPOINT (Laravel API v1) =======
//   GET /banners?lang=ar                 -> { data: [ ...banners ] }
//   GET /banners?lang=ar&placement=promo -> { data: [ ...one slot ] }
//
// One public endpoint serves every slot; each row carries its `placement` so
// the SPA decides which component renders it. The API only returns live rows
// (active AND inside the startsAt/endsAt window), already translated:
//   { id, placement, eyebrow, title, subtitle, ctaLabel, ctaUrl, image,
//     startsAt, endsAt }
//
// Copy is edited in the Laravel admin panel, so the storefront never hardcodes
// campaign text again — a new banner appears after the next page load.
export const getBanners = (lang, placement) =>
  api.get('/banners', {
    params: {
      ...(lang ? { lang } : {}),
      ...(placement ? { placement } : {}),
    },
  });
