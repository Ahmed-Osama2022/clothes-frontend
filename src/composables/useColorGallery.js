import { computed, ref, watch } from 'vue';

// ======= PER-COLOR GALLERY STATE (product page) =======
// The product page shows photos from two API sources:
//   - product.images[]      -> product-level gallery (GET /products/{slug})
//   - product.colorGroups[] -> one gallery per color   (GET /products/{slug}/colors)
//
// Default view = the photos of the color the shopper picked ("show me this
// color"). The pills switch to "All images" = the de-duplicated union. When the
// colors endpoint is unavailable, or that color has no photos yet, the gallery
// falls back to all images instead of rendering an empty frame.
//
// Kept as a composable (not inline in ProductView) so the selection rules are
// testable without a browser and can be reused by a future quick-view modal.
export const useColorGallery = (product, variants, selectedColor) => {
  const activeImage = ref(0);
  // 'color' = photos of the picked color, 'all' = every product photo.
  const galleryMode = ref('color');

  const allImages = computed(() => {
    const value = product.value;
    if (!value) return [];
    return value.allImages?.length ? value.allImages : (value.images ?? []);
  });

  // The variant carries the authoritative color key (linked by variantId in the
  // store), so the lookup survives any localized spelling of the color name.
  const selectedColorKey = computed(() => {
    if (!selectedColor.value) return '';
    const match = variants.value.find((variant) => variant.color === selectedColor.value && variant.colorKey);
    return match?.colorKey ?? '';
  });

  const selectedColorGroup = computed(() => {
    const groups = product.value?.colorGroups ?? [];
    if (!groups.length || !selectedColor.value) return null;
    if (selectedColorKey.value) return groups.find((group) => group.key === selectedColorKey.value) ?? null;
    // Fallback for a color the colors payload did not link to a variant id.
    return groups.find((group) => group.name === selectedColor.value) ?? null;
  });

  const colorImages = computed(() => selectedColorGroup.value?.images ?? []);
  const hasColorImages = computed(() => colorImages.value.length > 0);
  const showingAll = computed(() => galleryMode.value === 'all' || !hasColorImages.value);
  const gallery = computed(() => (showingAll.value ? allImages.value : colorImages.value));

  // The toggle only earns its place when the color's gallery is a real subset of
  // everything; a product with one color would just repeat the same thumbnails.
  const canToggleGallery = computed(
    () => hasColorImages.value && allImages.value.length > colorImages.value.length,
  );

  const selectedColorHex = computed(() => {
    if (!selectedColor.value) return '';
    const variant = variants.value.find((entry) => entry.color === selectedColor.value);
    return variant?.colorHex || selectedColorGroup.value?.colorHex || '';
  });

  // Alt text names the color that is actually on screen.
  const mainImageAlt = computed(() => {
    const name = product.value?.name ?? '';
    return showingAll.value || !selectedColor.value ? name : `${name} — ${selectedColor.value}`;
  });

  const setGalleryMode = (mode) => {
    galleryMode.value = mode === 'all' ? 'all' : 'color';
    activeImage.value = 0;
  };

  const resetGallery = () => {
    activeImage.value = 0;
    galleryMode.value = 'color';
  };

  // Picking a color immediately shows that color's photos (first one) and exits
  // "All images", so the choice is always reflected on screen.
  watch(selectedColorKey, resetGallery);

  // Never keep an index past the end when the source list shrinks.
  watch(gallery, (images) => {
    if (activeImage.value >= images.length) activeImage.value = 0;
  });

  return {
    activeImage,
    galleryMode,
    allImages,
    colorImages,
    hasColorImages,
    showingAll,
    gallery,
    canToggleGallery,
    selectedColorGroup,
    selectedColorHex,
    mainImageAlt,
    setGalleryMode,
    resetGallery,
  };
};
