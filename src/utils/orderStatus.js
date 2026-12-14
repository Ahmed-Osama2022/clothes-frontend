// ======= ORDER STATUS HELPERS =======
// The API's `orders.status` enum (see Order::STATUSES in the backend) is the
// single source of the lifecycle. The label comes from i18n (`orders.status.*`)
// so a language switch re-renders without a refetch, and the badge colours live
// here so the slim bar and the orders page can never drift apart.
export const ORDER_STATUSES = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'];

// Statuses that still need something from the shop (used for the bar's count).
export const ACTIVE_STATUSES = ['pending', 'processing', 'shipped'];

/**
 * Translated label for a status code; unknown codes fall back to the raw value
 * so a newly added backend status never renders an empty badge.
 */
export const orderStatusLabel = (t, status) =>
  ORDER_STATUSES.includes(status) ? t(`orders.status.${status}`) : status || '';

/**
 * Tailwind classes for the status pill. Delivered = green, cancelled = rose,
 * everything in-flight = amber/blue/purple so "shipped" reads as progress.
 */
export const orderStatusClasses = (status) => {
  switch (status) {
    case 'delivered':
      return 'bg-emerald-100 text-emerald-800 ring-emerald-200';
    case 'cancelled':
      return 'bg-rose-100 text-rose-800 ring-rose-200';
    case 'shipped':
      return 'bg-primary-100 text-primary-800 ring-primary-200';
    case 'processing':
      return 'bg-sky-100 text-sky-800 ring-sky-200';
    default:
      return 'bg-amber-100 text-amber-800 ring-amber-200';
  }
};
