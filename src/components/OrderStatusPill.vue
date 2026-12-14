<script setup>
import { useI18n } from 'vue-i18n';
import { orderStatusClasses, orderStatusLabel } from '../utils/orderStatus';

// ======= ORDER STATUS PILL (shared) =======
// One badge for the order lifecycle, used by the slim bar, the orders list and
// the order detail page. Colours + label resolution live in
// src/utils/orderStatus.js, so the three surfaces can never drift apart.
//
// Props
//   status  one of Order::STATUSES ('pending' | 'processing' | ...)
//   size    'xs' (bar / dense rows) | 'sm' (list header / detail header)
const props = defineProps({
  status: { type: String, default: '' },
  size: { type: String, default: 'sm' },
});

const { t } = useI18n();

// Tailwind needs whole class names in the source, so sizes are mapped here
// instead of being interpolated.
const sizeClasses = {
  xs: 'px-2 py-0.5 text-[11px]',
  sm: 'px-2.5 py-0.5 text-xs',
};
</script>

<template>
  <span
    class="inline-flex items-center rounded-full font-semibold ring-1 ring-inset"
    :class="[orderStatusClasses(props.status), sizeClasses[props.size] || sizeClasses.sm]"
  >
    {{ orderStatusLabel(t, props.status) }}
  </span>
</template>
