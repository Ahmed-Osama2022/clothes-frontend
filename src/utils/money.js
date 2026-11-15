import { useI18n } from 'vue-i18n';

// ======= MONEY FORMATTING (single place for the currency) =======
// Prices come from the API as strings ("24.99"), so every consumer converts to a
// number and then renders it through `money()`.
//
// The currency label is UI chrome -> it lives in the locale files as
// `currency.amount` (EN + AR), which keeps the symbol/placement in one place and
// makes a future multi-currency switch a locale-file edit, not a code sweep.
//
// Usage inside <script setup>:
//   const { money } = useMoney();
//   money(product.price)   ->  "24.99 L.E"
//   money(line.price * qty)
export const useMoney = () => {
  const { t } = useI18n();

  // `t` is reactive to the active locale, so a language switch re-renders every
  // amount without extra wiring.
  const money = (value) => t('currency.amount', { amount: Number(value || 0).toFixed(2) });

  return { money };
};
