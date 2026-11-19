# Customer Make-Order (Checkout) — Code Plan & Status

> Scope: let a **guest** browse and fill the cart, but require a **registered account** at the moment
> they start buying. Orders are placed against the live Laravel API.
> Last updated: 2026-11-19.

---

## 1. Goal (what the user asked for)

1. Adding to the cart must keep working for **guests** (no account, no network round-trip).
2. Starting the purchase must require a **registered/signed-in user**.
3. Implement the **checkout page** end-to-end against `POST /orders`.
4. Keep the project rules: API-first (no mock data), EN + AR strings, skeleton/error/empty states,
   shared components, Tailwind-only styling, buttons with press feedback, `Report.md` kept current.

---

## 2. Backend contract (read from `clothes-backend`, never edited)

| Method | Path | Auth | Body | Answers |
|---|---|---|---|---|
| `POST` | `/api/v1/orders` | `auth:sanctum` (Bearer) | `{ items: [{ product_variant_id, quantity }] }` | `201 { data: Order }` |
| | | | | `409 { message, status }` — line sold out / deactivated |
| | | | | `422 { message, errors }` — unknown variant, qty outside 1–99 |
| | | | | `401 { message, status }` — no / revoked token |
| `GET` | `/api/v1/orders/{id}` | owner or admin | — | `200 { data: Order }` |

- `StoreOrderRequest`: `items` required array min 1, `items.*.product_variant_id` integer + distinct +
  `exists:product_variants,id`, `items.*.quantity` integer 1–99.
- `OrderController@store` runs one transaction: reject inactive variants (`409`), guarded
  `decrement` on stock (`409` when short), snapshot `unit_price`, compute `total_amount` server-side.
- `OrderResource` returns `{ id, status, totalAmount, itemsCount, customer, items[], createdAt,
  updatedAt }`; each item carries `unitPrice`, `lineTotal`, and localized `product.title` /
  `variant.color`.
- **Prices, totals and stock are never read from the request.**
- **Gap:** `orders` has no phone/address/city columns (and `StoreOrderRequest` has no rules for
  them), so delivery details cannot be persisted yet. The contract lines up for a future migration.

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
     ↓ review lines, qty, contact + delivery fields
POST /orders { items:[{product_variant_id, quantity}] }
     ├── 201 → confirmation screen (server total) + cart cleared
     ├── 409 → "items changed" alert + backend detail, cart kept for editing
     ├── 422 → translated message above the button
     └── 401 → token cleared, back to /login?redirect=/checkout
```

---

## 4. Frontend pieces

| Piece | File | Status |
|---|---|---|
| Place-order endpoint | `src/api/orders.js` (`placeOrder`, `?lang=`, unwraps `{ data }`) | ✅ |
| Checkout page (form + summary + confirmation) | `src/views/CheckoutView.vue` | ✅ |
| `/checkout` route + `requiresAuth` meta | `src/router/index.js` | ✅ |
| Guard: guest → `/login?redirect=/checkout` | `src/router/index.js` | ✅ |
| Return to checkout after sign-in | `src/views/LoginView.vue` (already supported `redirect`) | ✅ |
| Cart line (drawer **and** checkout) | `src/components/CartLine.vue` (shared, `dense` prop) | ✅ |
| Form input (auth **and** checkout) | `src/components/FormField.vue` (renamed from `AuthField`, optional icon) | ✅ |
| Drawer "Checkout" navigates instead of toasting | `src/components/Navbar.vue` | ✅ |
| 401 remembers the current page | `src/api/client.js` (`?redirect=`) | ✅ |
| EN/AR copy (57 keys) | `src/i18n/locales/{en,ar}.js` → `checkout.*` | ✅ |
| Delivery details persisted server-side | needs `orders` columns + request rules | ⛔ TODO(api) |
| Order history page (`GET /orders`) | not built | ⛔ next |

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

## 6. Validation layers (checkout)

| Layer | Where | Rules |
|---|---|---|
| Live JS (while typing / on blur) | `CheckoutView` computed `jsErrors` | name ≥ 2, phone `^\+?[\d\s()-]{7,20}$`, address ≥ 5, city required |
| Cart rules | cart store + summary | qty clamped to stock, sold-out lines block submit |
| Backend (only after submit) | Laravel `422` / `409` | per-`items.*` errors and stock conflicts shown verbatim/translated |

- Backend messages are never shown before a submit; touching a field reveals only the JS rule.
- `409` renders a translated headline (`checkout.stockConflict`) plus the backend detail (which
  variant, how many left) and keeps the cart editable.
- `422` / offline / 5xx render one `role="alert"` block in the summary.

---

## 7. UI states on `/checkout`

| State | Rendering |
|---|---|
| Signed in + cart | items (editable) → contact → delivery → payment, sticky summary with total |
| Placing order | submit spinner (`pi-spinner pi-spin`), button disabled |
| `201` | confirmation: order number, status, **server** total, confirmed lines, delivery snapshot |
| Empty cart | translated empty block + "Browse the shop" |
| Session lost | "Sign in to check out" block + link back to `/login?redirect=/checkout` |
| `409` | amber conflict block (translated headline + backend detail + hint) |
| `422` / offline / 5xx | rose alert block with the translated/backend message |
| `401` | global handler clears the session and redirects to login (returns here after sign-in) |

No `data-aos` on the item list (re-keyed `v-for`); only the static page header animates.

---

## 8. Copy (EN + AR, 57 keys under `checkout.*`)

`title`, `subtitle`, `backToShop`, `yourItems`, `itemsCount`, `contactTitle`, `contactHint`,
`notYou`, `signOut`, `name`, `nameRequired`, `nameMin`, `phone`, `phonePlaceholder`,
`phoneRequired`, `phoneInvalid`, `addressTitle`, `address`, `addressPlaceholder`,
`addressRequired`, `addressMin`, `city`, `cityPlaceholder`, `cityRequired`, `paymentTitle`,
`cashOnDelivery`, `paymentHint`, `summaryTitle`, `subtotal`, `shipping`, `free`, `total`,
`placeOrder`, `placingOrder`, `secureNote`, `emptyTitle`, `emptyHint`, `emptyCta`, `signInTitle`,
`signInHint`, `signInCta`, `successTitle`, `successHint`, `successToast`, `orderNumber`,
`orderStatus`, `deliveryTo`, `placedOn`, `fixFields`, `unavailableItems`, `stockConflict`,
`stockConflictHint`, `status.{pending,processing,shipped,delivered,cancelled}`.
Removed: `nav.checkoutSoon` (the drawer now navigates).

---

## 9. Verification performed

**Live API (curl/node, cleaned up afterwards):**

| Check | Result |
|---|---|
| Guest `POST /orders` | `401 { message: "Authentication required. Please login first" }` |
| Register probe customer | `201` (token issued) |
| `POST /orders?lang=ar` with 2 × variant | `201`, `totalAmount "82.00"`, `itemsCount 1`, `status pending`, Arabic `product.title` |
| Stock after order | `13 → 11` (server-side decrement) |
| Quantity above stock | `409 "Size «S» is out of stock: only 11 left, 99 requested."` |
| Unknown variant | `422` with `errors["items.0.product_variant_id"]` |
| Duplicate variant lines | `422 "Each variant may appear only once…"` |
| Cleanup | order removed (cascade), probe user + tokens deleted, stock restored to 13 |

**Frontend harness (real modules through Vite, 35/35 assertions):**
`placeOrder` → `POST /orders` with `?lang=`, only `{product_variant_id, quantity}`, unwraps `{ data }`;
`409` keeps status + detail; `422` exposes `errors`; guest add/qty/remove/persist with **zero network
calls**; stock cap respected; guest `/checkout` → `login?redirect=/checkout`; signed-in allowed;
signed-in `/login` still bounces home; EN + AR render (heading, lines, fields, prefilled name,
email, cash on delivery, totals, `Place order`); empty cart block; signed-out block without a
submit button.

**Static checks:** 29/29 SFCs compile, i18n parity 233/233 keys, Prettier clean,
`node --check` on the JS modules, Tailwind build clean, dev server transforms every new/changed
module (and `/checkout` SPA fallback) with `200`.

---

## 10. Remaining work (ordered)

1. **Persist delivery details** — `TODO(api)`: add `phone`, `address`, `city` to `orders`
   (+ `StoreOrderRequest` rules + `OrderResource`), then the payload already sent starts being saved;
   mirror the values in the confirmation screen with the API response instead of local state.
2. **Order history / "My orders"** — `GET /orders/{id}` exists for the owner; needs a list endpoint
   (`GET /me/orders` is designed but not routed) and a page.
3. **Payment** — the API has no gateway; the page states cash on delivery. Add a payment method
   block when a provider ships.
4. **Guest cart merge on sign-in** — currently the guest cart simply survives sign-in (same browser,
   same `localStorage`). `POST /cart/merge` would be needed for cross-device carts.
5. **409 auto-correction** — optionally refetch the affected product and re-clamp the line instead of
   asking the shopper to edit quantities.
6. **Tests** — add the checkout assertions above to Vitest + a Playwright smoke
   (add → checkout → login → order → confirmation).
