<script setup>
import { computed } from 'vue';
import { RouterLink } from 'vue-router';

// ======= BANNER CTA LINK =======
// A banner's `ctaUrl` is edited by the shop admin, so it can be an internal SPA
// route ("/shop") or a full external link ("https://…"). RouterLink only knows
// about internal routes, so this picks the right element:
//   - internal path  -> <RouterLink> (client-side navigation, no reload)
//   - external / mail / tel -> plain <a> (new tab, noopener for safety)
//
// A single dynamic root keeps attribute fallthrough working, so classes passed
// by the parent land on the rendered link and each banner keeps its styling.
const props = defineProps({
  to: { type: String, required: true },
});

const isExternal = computed(() => /^(https?:)?\/\//i.test(props.to) || /^(mailto:|tel:)/i.test(props.to));
</script>

<template>
  <component
    :is="isExternal ? 'a' : RouterLink"
    v-bind="isExternal ? { href: to, target: '_blank', rel: 'noopener noreferrer' } : { to }"
  >
    <slot />
  </component>
</template>
