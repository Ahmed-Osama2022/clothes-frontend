# Customer Make-Order (Checkout) — Code Plan & Status

> Scope: let a **guest** browse and fill the cart, but require a **registered account** at the moment
> they start buying. Orders are placed against the live Laravel API and priced server-side, including
> the delivery zone.
> Last updated: 2026-11-19.

---

## 1. Goal (what the user asked for)

1. Adding to the cart must keep working for **guests** (no account, no network round-trip).
2. Starting the purchase must require a **registered/signed-in user**.
3. Implement the **checkout page** end-to-end against `POST /orders`.
4. Mirror the backend's new order model: delivery zones, a decomposed money breakdown, a human order
   number and frozen line snapshots.
5. Keep the project rules: API-first (no mock data), EN + AR strings, skeleton/error/empty states,
   shared components, Tailwind-only styling, buttons with press feedback, `Report.md` kept current.

---

## 2. Backend contract (read from `clothes-backend`, never edited)

### 2.1 Delivery zones — public

| Method | Path | Auth | Answers |
|---|---|---|---|
| `GET` | `/api/v1/shipping-zones?lang=en\|ar` | public | `200 { data: [ { id, name, fee, freeOver } ] }` |

- Only **active** zones, ordered by `sort_order` then `id`.
- `name` follows `?lang` (English fallback).
- `fee` / `freeOver` are decimal strings (`"50.00"`); `freeOver` is the goods subtotal from which
  delivery is free, or `null` (never free). The threshold is **inclusive**.
- The storefront never sends a fee — only the chosen zone id.

### 2.2 Place an order — authenticated

| Method | Path | Auth | Body | Answers |
|---|---|---|---|---|
| `POST` | `/api/v1/orders` | `auth:sanctum` | `{ items: [{ product_variant_id, quantity }], shipping_zone_id }` | `201 { data: Order }` |
| | | | | `409 { message, status }` — line sold out / deactivated |
| | | | | `422 { message, errors }` — bad cart **or** missing/inactive zone |
| | | | | `401 { message, status }` — no / revoked token |

- `StoreOrderRequest`: `items` required array min 1; `items.*.product_variant_id` integer, distinct,
  `exists:product_variants,id`; `items.*.quantity` integer 1–99; `shipping_zone_id` required, integer,
  `exists:shipping_zones,id` **where `is_active = true`**.
- `OrderController@store` runs one transaction: re-reads the active zone, rejects inactive variants
  (`409`), guarded `decrement` on stock (`409` when short), snapshots each unit price, computes the
  subtotal in cents, applies `zone.feeFor(subtotal)` (free-over included) and stores
  `total_amount = subtotal + shipping_amount - discount_amount`.
- `OrderResource` returns:
  `{ id, number, status, subtotal, shippingAmount, shippingLabel, discountAmount, totalAmount,
  itemsCount, customer, items[], createdAt, updatedAt }`.
- Each line carries `unitPrice`, `lineTotal`, plus frozen `productName`, `variantLabel`, `sku` and a
  compact `product` / `variant` snapshot.
- **Prices, the shipping fee and the total are never read from the request.**
- **Gap:** `orders` still has no recipient/phone/address/city columns (the backend plan lists them as
  the next step), so delivery *details* cannot be persisted yet. The contract lines up for the future
  migration.

---

## 3. End-to-end flow

```
guest: browse → add to cart (localStorage 'cart_key')            ✅ works offline, no login
     ↓ cart drawer → "Checkout"
/checkout (meta.requiresAuth)
     ↓ router guard: not signed in
/login?redirect=/checkout  →  sign in / register
     ↓ LoginView pushes route.query.redirect
/checkout again — the cart is untouched
     ↓ GET /shipping-zones (public) → pick a zone (fee preview)
     ↓ review lines, qty, contact + address, zone
POST /orders { items:[{product_variant_id, quantity}], shipping_zone_id }
     ├── 201 → confirmation (order number, money breakdown, line snapshots) + cart cleared
     ├── 409 → "items changed" alert + backend detail, cart kept for editing
     ├── 422 items.* → translated message above the button
     ├── 422 shipping_zone_id → alert + clear selection + refetch zones
     └── 401 → token cleared, back to /login?redirect=/checkout
```

---

## 4. Frontend pieces

| Piece | File | Status |
|---|---|---|
| Delivery zones endpoint | `src/api/shipping.js` (`getShippingZones`, `?lang=`) | ✅ |
| Delivery store (loading/error/retry, `feeFor`) | `src/stores/shipping.js` | ✅ |
| Checkout page (items + zone + address + summary + confirmation) | `src/views/CheckoutView.vue` | ✅ |
| Delivery zone skeleton | `src/components/skeletons/ShippingZoneSkeleton.vue` | ✅ |
| Place-order endpoint | `src/api/orders.js` (`placeOrder`, `?lang=`, unwraps `{ data }`) | ✅ |
| `/checkout` route + `requiresAuth` meta | `src/router/index.js` | ✅ |
| Guard: guest → `/login?redirect=/checkout` | `src/router/index.js` | ✅ |
| Return to checkout after sign-in | `src/views/LoginView.vue` (already supported `redirect`) | ✅ |
| Cart line (drawer **and** checkout) | `src/components/CartLine.vue` (shared, `dense` prop) | ✅ |
| Form input (auth **and** checkout) | `src/components/FormField.vue` (renamed from `AuthField`, optional icon) | ✅ |
| Drawer "Checkout" navigates instead of toasting | `src/components/Navbar.vue` | ✅ |
| 401 remembers the current page | `src/api/client.js` (`?redirect=`) | ✅ |
| EN/AR copy (67 keys) | `src/i18n/locales/{en,ar}.js` → `checkout.*` | ✅ |
| Recipient/address persisted server-side | needs `orders` columns + request rules | ⛔ TODO(api) |
| Order history page (`GET /me/orders`) | not built (list route designed, not exposed) | ⛔ next |

### Route

```js
{
  path: '/checkout',
  name: 'checkout',
  component: () => import('../views/CheckoutView.vue'),
  meta: { requiresAuth: true },
}
```

### Guard rules (single `beforeEach`)

- `['login', 'register']` + signed in → `{ name: 'home', replace: true }`.
- `to.meta.requiresAuth` + guest → `{ name: 'login', query: { redirect: to.fullPath }, replace: true }`.

---

## 5. Guest cart guarantees

- `src/stores/cart.js` is **pure client state**: `add` / `setQty` / `remove` / `clear` only touch
  `localStorage['cart_key']`, so a guest can add to the cart with the API offline.
- Lines are keyed by **variant id** (size + color), carry a stock snapshot (`maxQty`) and an
  `available` flag; `syncProduct()` re-clamps them when the product page reloads.
- The drawer's checkout button still refuses when:
  - the catalog is unreachable (an order needs a server-side stock/price check), or
  - a persisted line is sold out/deactivated (`hasUnavailable`).
- Otherwise it routes to `/checkout`; the guard handles "not signed in".

---

## 6. Delivery zones on the checkout page

| State | Rendering |
|---|---|
| Loading | `ShippingZoneSkeleton` (3 radio-card rows, shimmer, `role="status"` + `aria-live`) |
| Loaded | radio cards: zone name, fee (`Free` when `freeOver` reached), “Free delivery over {amount}”; place-order enabled |
| Outage (`OFFLINE`/`SERVER`) | amber `ErrorState` with manual retry + auto-retry every 15 s; place-order disabled |
| `404` / empty list | “No delivery zone is available right now.” + retry; place-order disabled |
| Zone retired at submit (`422 shipping_zone_id`) | alert with the backend detail, selection cleared, list re-fetched |

- No `sessionStorage` mirror (unlike the catalog): delivery prices are policy and the server re-prices
  the order, so a stale fee could promise a total the API will not charge.
- `feeFor(zone, subtotal)` reproduces the server rule for the preview only (inclusive threshold,
  `null` = never free).
- Switching language reloads the zone names for the new locale; the chosen id is kept.

---

## 7. Validation layers (checkout)

| Layer | Where | Rules |
|---|---|---|
| Live JS (while typing / on blur) | `CheckoutView` computed `jsErrors` | name ≥ 2, phone `^\+?[\d\s()-]{7,20}$`, address ≥ 5, city required |
| Delivery | `CheckoutView` + `stores/shipping.js` | a loaded zone must be selected; the API must have answered |
| Cart rules | cart store + summary | qty clamped to stock, sold-out lines block submit |
| Backend (only after submit) | Laravel `422` / `409` | per-`items.*` errors, `shipping_zone_id` errors and stock conflicts shown verbatim/translated |

- Backend messages are never shown before a submit; touching a field reveals only the JS rule.
- `409` renders a translated headline (`checkout.stockConflict`) plus the backend detail (which
  variant, how many left) and keeps the cart editable.
- `422` / offline / 5xx render one `role="alert"` block in the summary; a zone-specific `422` also
  refreshes the rate table.

---

## 8. UI states on `/checkout`

| State | Rendering |
|---|---|
| Signed in + cart | items (editable) → contact → **delivery zone** → address → payment, sticky summary with subtotal, zone fee and preview total |
| Summary note | “Prices and delivery are recalculated by the shop when you place the order.” (server is authoritative) |
| Placing order | submit spinner (`pi-spinner pi-spin`), button disabled |
| `201` | confirmation: order `number`, status, money breakdown (`subtotal`, shipping label + amount, discount, total), frozen lines (`productName`, `variantLabel`, `sku`, `lineTotal`), delivery snapshot |
| Empty cart | translated empty block + "Browse the shop" |
| Session lost | "Sign in to check out" block + link back to `/login?redirect=/checkout` |
| `409` | amber conflict block (translated headline + backend detail + hint) |
| `422` / offline / 5xx | rose alert block with the translated/backend message |
| `401` | global handler clears the session and redirects to login (returns here after sign-in) |

No `data-aos` on the item list or the zone list (re-keyed `v-for`); only the static page header
animates.

---

## 9. Copy (EN + AR, 67 keys under `checkout.*`)

`title`, `subtitle`, `backToShop`, `yourItems`, `itemsCount`, `contactTitle`, `contactHint`,
`notYou`, `signOut`, `name`, `nameRequired`, `nameMin`, `phone`, `phonePlaceholder`,
`phoneRequired`, `phoneInvalid`, `addressTitle`, `address`, `addressPlaceholder`,
`addressRequired`, `addressMin`, `city`, `cityPlaceholder`, `cityRequired`, `deliveryTitle`,
`deliveryHint`, `zoneRequired`, `zoneUnavailable`, `noZones`, `freeOver`, `chooseZone`,
`paymentTitle`, `cashOnDelivery`, `paymentHint`, `summaryTitle`, `subtotal`, `shipping`,
`discount`, `free`, `total`, `summaryNote`, `placeOrder`, `placingOrder`, `secureNote`,
`emptyTitle`, `emptyHint`, `emptyCta`, `signInTitle`, `signInHint`, `signInCta`, `successTitle`,
`successHint`, `successToast` (`{number}`), `orderNumber`, `orderStatus`, `deliveryTo`, `sku`,
`placedOn`, `fixFields`, `unavailableItems`, `stockConflict`, `stockConflictHint`,
`status.{pending,processing,shipped,delivered,cancelled}`.
Removed: `nav.checkoutSoon` (the drawer now navigates).

---

## 10. Verification performed

**Live API (node/curl, cleaned up afterwards):**

| Check | Result |
|---|---|
| `GET /shipping-zones?lang=en` | `200`, 5 seeded zones, decimal strings (`50.00` / `1500.00`, … `100.00` / `null`) |
| `GET /shipping-zones?lang=ar` | `200`, Arabic names (`القاهرة والجيزة`, …) |
| Guest `POST /orders` | `401 { message: "Authentication required. Please login first" }` |
| Registered `POST /orders` **without** zone | `422 errors.shipping_zone_id` — “Please choose a delivery zone.” |
| Unknown / inactive zone | `422` — “The selected delivery zone is not available…” |
| `POST /orders?lang=ar` with zone 1 | `201`, `number "ORD-2026-000030"`, `subtotal "49.98"`, `shippingAmount "50.00"`, `shippingLabel "القاهرة والجيزة"`, `discountAmount "0.00"`, `totalAmount "99.98"`, line snapshots (`productName`, `variantLabel "White / S"`, `sku`) |
| Client-sent `shipping_amount: "0.00"` / `total_amount: "0.01"` | ignored — charged `50.00` / `74.99` |
| Stock | `13 → 10` across the probe orders; restored to 13 during cleanup |
| Cleanup | probe orders force-deleted, user + tokens deleted, stock restored |

**Frontend harness (real modules through Vite, 60/60 assertions):**
`/shipping-zones` is called with `?lang=`, strings preserved and normalized; `feeFor` charges below
the threshold, is free **at** it (inclusive) and above it, `null` = never free; SERVER errors clear
the zones, flag the outage and `retry()` recovers; the live table returns the 5 zones in EN + AR and
a locale switch reloads the names; `placeOrder` sends the chosen `shipping_zone_id` and **no**
amount fields, and unwraps `number`/`subtotal`/`shippingAmount`/snapshots; a `422` exposes
`errors.shipping_zone_id`; guest `/checkout` → `login?redirect=/checkout`; signed-in allowed; EN + AR
render (heading, delivery zone section, API zone names/fees, free-over hint, “Choose a zone”, cart
line, four fields, prefilled name, email, cash on delivery, `Place order`, no raw keys); loading →
shimmer skeleton + disabled submit; outage → retry block + disabled submit; empty cart and
signed-out blocks.

Earlier pass (still valid, store unchanged): guest add / re-quantify / remove with **zero network
calls**, stock cap respected, cart persisted to `localStorage['cart_key']`.

**Static checks:** 30/30 SFCs compile, i18n parity 243/243 keys, Prettier clean on touched files,
`node --check` on the JS modules, Tailwind build clean, dev server transforms every new/changed
module (and `/checkout` SPA fallback) with `200`.

---

## 11. Remaining work (ordered)

1. **Persist delivery details** — `TODO(api)`: add recipient name, phone, address, city to `orders`
   (+ `StoreOrderRequest` rules + `OrderResource`), then the payload already sent starts being saved;
   show the persisted values on the confirmation screen instead of local state.
2. **Order history / "My orders"** — `GET /orders/{id}` exists for the owner; needs a list endpoint
   (`GET /me/orders` is designed but not routed) and a page that reuses the money breakdown + line
   snapshots already returned.
3. **Payment** — the API has no gateway; the page states cash on delivery.
4. **Guest cart merge on sign-in** — the guest cart survives sign-in in the same browser
   (`localStorage`); cross-device carts need `POST /cart/merge`.
5. **Free-shipping threshold UX** — optionally suggest the cheapest zone that reaches `freeOver`
   (the current page shows the hint per zone without steering).
6. **409 auto-correction** — optionally refetch the affected product and re-clamp the line instead of
   asking the shopper to edit quantities.
7. **Tests** — move the assertions above into Vitest + a Playwright smoke
   (add → checkout → login → pick zone → order → confirmation).
