import { i18n } from '../i18n';
import api from './client';

// ======= ORDER ENDPOINTS (Laravel API v1) =======
// POST /orders  (route: auth:sanctum -> the signed-in customer owns the order)
//   body: { items: [ { product_variant_id, quantity } ], shipping_zone_id }
//   201:  { data: { id, number, status, subtotal, shippingAmount,
//                    shippingLabel, discountAmount, totalAmount, itemsCount,
//                    customer, items[], createdAt } }
//   409:  { message, status }  -> a line sold out / was deactivated; the whole
//                                  transaction is rolled back (nothing is charged)
//   422:  { message, errors }  -> malformed cart (unknown variant, qty 1..99)
//                                  or missing/inactive `shipping_zone_id`
//
// The server snapshots the price of every line, resolves the delivery fee from
// the chosen zone (applying its `free_over` threshold) and computes
// `totalAmount = subtotal + shippingAmount - discountAmount` itself, so the
// request only ever carries variant ids, quantities and the zone id.
//
// Each order line also comes back with frozen snapshots — `productName`,
// `variantLabel`, `sku`, `lineTotal` — so a receipt still renders after the
// catalog product or shipping zone is renamed/deleted.
//
// A guest can browse and fill the cart freely — this call (and therefore
// buying) is the point where a session is required; a 401 clears the local
// token and sends the shopper to /login (see src/api/client.js).
//
// The checkout form still collects recipient/delivery details. `orders` has no
// phone/address/city columns yet, so Laravel drops the extra keys
// (`validated()` keeps only `items` + `shipping_zone_id`); they are sent in the
// documented shape so the day the columns land nothing here has to change.
// TODO(api): add recipient/phone/address/city to `orders` (+ StoreOrderRequest
// rules) and return them from OrderResource.
const lang = () => i18n.global.locale.value;

// The response interceptor hands back the JSON body, so unwrap the `{ data }`
// envelope once: callers get the order object.
const unwrap = (body) => body?.data ?? body;

export const placeOrder = async (payload) =>
  unwrap(await api.post('/orders', payload, { params: { lang: lang() } }));
