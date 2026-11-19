import { defineStore } from 'pinia';
import { getShippingZones } from '../api/shipping';
import { useLocaleStore } from './locale';

// ======= SHIPPING STORE (GET /shipping-zones) =======
// Delivery is a rate table edited by the shop admin. The storefront lists the
// active zones (already localized by `?lang=`), lets the customer pick one and
// sends only its id at checkout — the fee, the free-shipping threshold and the
// final total are computed server-side.
//
//   { id, name, fee, freeOver }   fee / freeOver are numbers here
//
// Deliberately NO sessionStorage mirror (unlike the catalog): delivery prices
// are policy and the server re-prices the order when it is placed. Showing a
// saved fee could promise a total the API will not charge, so a failed load
// renders ErrorState + retry and blocks the place-order button instead.
const mapZone = (zone) => ({
  id: Number(zone?.id),
  name: typeof zone?.name === 'string' ? zone.name.trim() : '',
  fee: Number(zone?.fee ?? 0),
  // null/''/undefined all mean "never free"; anything else is a money amount.
  freeOver:
    zone?.freeOver === null || zone?.freeOver === undefined || zone?.freeOver === ''
      ? null
      : Number(zone.freeOver),
});

export const useShippingStore = defineStore('shipping', {
  state: () => ({
    zones: [],
    // Locale of the names currently in `zones` (null = nothing loaded yet).
    locale: null,
    loading: false,
    error: null,
  }),
  getters: {
    hasData: (state) => state.zones.length > 0,
    // Error taxonomy from src/api/client.js: OFFLINE/SERVER = try again later.
    isUnavailable: (state) => ['OFFLINE', 'SERVER'].includes(state.error?.code),
    isMissing: (state) => state.error?.code === 'NOT_FOUND',
    // Delivery charge for a goods-only subtotal. `freeOver` is inclusive and
    // only applies when the zone has a threshold (null = always charged).
    feeFor: () => (zone, subtotal) => {
      if (!zone) return null;
      const goods = Number(subtotal) || 0;
      if (zone.freeOver !== null && goods >= zone.freeOver) return 0;
      return zone.fee;
    },
  },
  actions: {
    async load({ force = false } = {}) {
      const { locale } = useLocaleStore();

      if (!force && this.locale === locale && this.hasData) return;

      // Locale changed: drop the old names instead of mixing languages.
      if (this.locale !== locale) this.zones = [];

      this.loading = true;
      this.error = null;

      try {
        const response = await getShippingZones(locale);
        this.zones = (response?.data ?? []).map(mapZone).filter((zone) => zone.id && zone.name);
        this.locale = locale;
      } catch (error) {
        this.zones = [];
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
