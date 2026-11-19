import { i18n } from '../i18n';
import api from './client';

// ======= ORDER ENDPOINTS (Laravel API v1) =======
// POST /orders  (route: auth:sanctum -> the signed-in customer owns the order)
//   body: { items: [ { product_variant_id, quantity } ] }
//   201:  { data: { id, status, totalAmount, itemsCount, customer, items[], createdAt } }
//   409:  { message, status }  -> a line sold out / was deactivated; the whole
//                                  transaction is rolled back (nothing is charged)
//   422:  { message, errors }  -> malformed cart (unknown variant, qty 1..99)
//
// The server snapshots the price of every line from the database and computes
// `totalAmount` itself, so the request only ever carries variant ids + qty.
// A guest can browse and fill the cart freely — this call (and therefore buying)
// is the point where a session is required; a 401 clears the local token and
// sends the shopper to /login (see src/api/client.js).
//
// The checkout form also collects contact/delivery details. `orders` has no
// columns for them yet, so Laravel drops the extra keys (`validated()` keeps
// only `items`); they are sent in the documented shape so the day the columns
// land nothing here has to change.
// TODO(api): add phone/address/city to `orders` (+ StoreOrderRequest rules) and
// return them from OrderResource.
const lang = () => i18n.global.locale.value;

// The response interceptor hands back the JSON body, so unwrap the `{ data }`
// envelope once: callers get the order object.
const unwrap = (body) => body?.data ?? body;

export const placeOrder = async (payload) =>
  unwrap(await api.post('/orders', payload, { params: { lang: lang() } }));
