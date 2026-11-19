import { i18n } from '../i18n';
import api from './client';

// ======= DELIVERY ZONES ENDPOINT (Laravel API v1) =======
//   GET /shipping-zones?lang=en|ar
//     -> { data: [ { id, name, fee, freeOver } ] }
//
// Public on purpose: the checkout shows delivery prices before the customer
// signs in. `fee` and `freeOver` arrive as decimal strings (money is never a
// float in this API); `freeOver` is the goods subtotal from which delivery is
// free, or null when the zone never ships free.
//
// The client NEVER sends an amount: POST /orders carries only
// `shipping_zone_id`, and the server resolves the active zone, applies its
// `free_over` threshold and snapshots the charge on the order.
export const getShippingZones = (lang) =>
  api.get('/shipping-zones', { params: { lang: lang ?? i18n.global.locale.value } });
