// ======= EDITORIAL SITE CONTENT (not API data) =======
// Everything below is hand-written marketing content that has no endpoint yet,
// so it lives here as a single clearly-labelled module instead of pretending to
// be API data. Home-page banners and hero slides are NO LONGER here: they are
// managed in the Laravel admin panel and fetched from GET /banners
// (stores/banners.js).
//
// TODO(api): replace each block when the backend ships the matching endpoint
// (see Report.md -> "Backend gaps"):
//   testimonials -> GET /home -> data.testimonials
//   categoryEyebrows -> GET /categories (an `eyebrow` column)
//
// Fields inside `en` / `ar` are resolved at render time with pickByLocale()
// (src/i18n/index.js). Shared fields (image, avatar, rating) live outside the
// locale map because they are language-independent.
import { pickByLocale } from '../i18n';

// -------------------- TESTIMONIALS --------------------
// Consumed by components/Testimonials.vue (6s auto-rotating carousel).
export const testimonials = [
  {
    author: 'Sarah M.',
    rating: 5,
    avatar: 'https://i.pravatar.cc/80?img=5',
    role: { en: 'Verified buyer', ar: 'مشترية موثقة' },
    text: {
      en: 'The fabric quality blew me away — the tee still looks new after a dozen washes.',
      ar: 'جودة القماش أذهلتني — التيشيرت ما زال يبدو جديدًا بعد أكثر من اثنتي عشرة غسلة.',
    },
  },
  {
    author: 'James L.',
    rating: 5,
    avatar: 'https://i.pravatar.cc/80?img=12',
    role: { en: 'Repeat customer', ar: 'عميل دائم' },
    text: {
      en: 'Exactly as pictured, fits true to size, and shipping was fast. My whole summer wardrobe came from here.',
      ar: 'مطابق تمامًا للصور، المقاس مضبوط، والشحن كان سريعًا. خزانتي الصيفية كلها من هنا.',
    },
  },
  {
    author: 'Priya R.',
    rating: 4,
    avatar: 'https://i.pravatar.cc/80?img=45',
    role: { en: 'First order', ar: 'طلبية أولى' },
    text: {
      en: 'Great value and the returns process was painless. Which is exactly what you want.',
      ar: 'قيمة ممتازة وإجراءات الإرجاع سهلة وبلا تعقيد. وهذا بالضبط ما نريده.',
    },
  },
];

// -------------------- CATEGORY EYEBROWS --------------------
// The API returns `title` + `description` but no short eyebrow line. This map
// supplies the accent label used on the home tiles, keyed by API slug. Unknown
// slugs fall back to the generic `featured.eyebrow` translation.
export const categoryEyebrows = {
  'signature-collection': { en: 'New Season 2026', ar: 'موسم جديد 2026' },
  'mid-season-sale': { en: 'Up to 50% Off', ar: 'خصم حتى 50%' },
  'best-sellers': { en: 'New Arrivals', ar: 'وصل حديثًا' },
};

export const categoryEyebrow = (slug) => (categoryEyebrows[slug] ? pickByLocale(categoryEyebrows[slug]) : '');
