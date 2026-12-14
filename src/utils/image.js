// ======= IMAGE HELPERS (storefront) =======
// Order photos are served straight from the URL the API snapshotted at
// checkout, and that URL can be one of two things:
//
//   * an absolute Unsplash URL (seeded catalog): `https://images.unsplash.com/
//     photo-...?auto=format&fit=crop&w=900&h=1200&q=80`
//   * a public-disk path already resolved by the API to
//     `https://api.clothes.test/storage/...` (admin uploads)
//
// A receipt thumbnail is ~64–96px wide, so downloading the 900×1200 original
// would waste the customer's bandwidth and the shop's CDN for nothing. Unsplash
// resizes on the fly via `w`/`h`/`q`, so we rewrite those params and let the
// remote service do the work: the server never resizes anything, and the
// browser only pulls a few KB per thumb.
//
// Anything else (uploads, third-party hosts, missing values) is passed through
// untouched — we never guess another host's resize API.

const RESIZABLE_HOSTS = ['images.unsplash.com'];

/**
 * Return a right-sized URL for a thumbnail.
 *
 * @param {string|null|undefined} url      snapshot URL / path from the API
 * @param {object} [options]
 * @param {number} [options.width=160]     requested intrinsic width in px
 * @param {number} [options.height=200]    requested intrinsic height in px
 * @param {number} [options.quality=70]    JPEG quality (Unsplash `q`)
 * @returns {string} original URL when it cannot be resized, '' when empty
 */
export const thumbUrl = (url, { width = 160, height = 200, quality = 70 } = {}) => {
  if (!url) return '';

  let parsed;
  try {
    parsed = new URL(url, window.location.origin);
  } catch {
    // Not a parseable URL (or no window): hand it back as-is.
    return url;
  }

  if (!RESIZABLE_HOSTS.includes(parsed.hostname)) return url;

  // Signed/unsplash `ixid` URLs keep working with overridden params.
  parsed.searchParams.set('auto', 'format');
  parsed.searchParams.set('fit', 'crop');
  parsed.searchParams.set('w', String(width));
  parsed.searchParams.set('h', String(height));
  parsed.searchParams.set('q', String(quality));

  return parsed.toString();
};

/**
 * `srcset` for a thumbnail so 2x/3x screens get a sharper (but still small)
 * file instead of the full-size original.
 *
 * @param {string|null|undefined} url
 * @param {object} [options]
 * @param {number} [options.width=160] 1x width
 * @param {number} [options.height=200] 1x height
 * @returns {string} e.g. "…&w=160&h=200 1x, …&w=320&h=400 2x" or ''
 */
export const thumbSrcSet = (url, { width = 160, height = 200 } = {}) => {
  if (!url) return '';

  const one = thumbUrl(url, { width, height });
  // Pass-through URLs cannot be upscaled by us: a single candidate is enough.
  if (one === url) return '';

  const two = thumbUrl(url, { width: width * 2, height: height * 2 });

  return `${one} 1x, ${two} 2x`;
};
