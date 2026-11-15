# Next pass — Orders API integration (after 1 Nov)

Plan for wiring the storefront to the new `/api/v1/orders` endpoint, plus the backend changes that
are needed before checkout can actually sell anything.

Status: backend `/api/v1/orders` is **live but unusable from the storefront yet**, because every
order route is behind `auth:sanctum` and there are still no `/auth/*` routes. The sections below
build the frontend against the real contract, degrade honestly until auth ships, and list what the
backend must change.

---

## 1. What the backend actually exposes now (verified)

Verified against `routes/api.php`, `OrderController`, `StoreOrderRequest`, `OrderResource`,
`OrderItemResource`, `OrderPolicy`, `bootstrap/app.php` and `tests/Feature/OrderEndpointTest.php`,
plus live HTTP probes (no writes).

| Method | Path | Auth | Result |
|---|---|---|---|
| POST | `/api/v1/orders` | Sanctum (customer) | `201 { data: order }`, stock decremented atomically |
| GET | `/api/v1/orders` | Sanctum **admin only** | `200` for admin, `403` for a customer |
| GET | `/api/v1/orders/{id}` | owner or admin | `200`, `403`, or JSON `404 {message, status}` |
| PUT/PATCH | `/api/v1/orders/{id}` | admin only | status in `pending, processing, shipped, delivered, cancelled` |
| DELETE | `/api/v1/orders/{id}` | admin only | `204` |

Request body (checkout):

```json
{ "items": [ { "product_variant_id": 297, "quantity": 2 } ] }
```

Rules: `items` min 1, each `product_variant_id` must exist **and appear only once**, `quantity`
integer `1..99`. Prices are never accepted — the server snapshots `variant.price ?? product.price`
and recomputes `totalAmount`.

Order payload:

```json
{ "data": {
  "id": 24, "status": "pending", "totalAmount": "39.98", "itemsCount": 1,
  "customer": { "id": 11, "name": "...", "email": "..." },
  "items": [ { "id": 41, "productId": 7, "productVariantId": 21, "quantity": 2,
               "unitPrice": "19.99", "lineTotal": "39.98",
               "product": { "id": 7, "slug": "...", "name": "...", "title": "..." },
               "variant": { "id": 21, "size": "M", "color": "...", "colorHex": "#fff", "sku": "..." } } ],
  "createdAt": "2026-11-01T20:30:00+02:00", "updatedAt": "..."
} }
```

Error shapes confirmed:

| Status | Body | Notes |
|---|---|---|
| 401 | `{ message: "Authentication required. Send a Sanctum bearer token.", status: 401 }` | custom renderer, no `errors` |
| 403 | `{ message: "This action is unauthorized." }` | policy gate |
| 409 | `{ message: "Size «M» is out of stock: only 0 left, 2 requested.", status: 409 }` | **no machine-readable code, no `errors`** |
| 422 | `{ message: "...", errors: { "items.0.product_variant_id": [...] } }` | standard Laravel |
| 404 | `{ message: "Order (99) not found, ...", status: 404 }` | explicit lookup |

Also verified: `OPTIONS /orders` allows `authorization` + `content-type` with
`Access-Control-Allow-Origin: *`, so **Bearer-token mode works cross-origin** and
`withCredentials` must stay `false`.

---

## 2. What must change on the backend (blocking or costly if ignored)

**P0 — blocks any real purchase**

1. **Auth routes.** `/auth/register`, `/auth/login`, `/auth/logout`, `/auth/me` are documented as
   planned but return 404. Until they exist the storefront can only ever receive 401 on checkout.
   Frontend keeps the UI and shows the translated "not available" message.
2. **Order history endpoint.** `GET /orders` is admin-only and `GET /orders/{id}` requires an id the
   customer can never discover. Add `GET /api/v1/me/orders` (already in the docs' planned list) or
   `GET /orders?scope=mine`, paginated, newest first, same `OrderResource`.
3. **Checkout payload has no delivery data.** Only `items` is accepted. A clothes order needs at
   least `shipping_address`, `phone`, and a `notes` field; `payment_method` if cash-on-delivery is
   supported. Without this, the "order" cannot actually be fulfilled.
4. **`GET /api/v1/auth/me` alias.** The frontend calls `/auth/me`; the backend only has `/api/user`
   (outside `v1`). Either add the alias or change the frontend path (see §3.6).

**P1 — correctness / UX**

5. **409 has no structured payload.** The UI can only show the server's English sentence and cannot
   mark *which* cart line failed. Please add a stable code + ids, e.g.
   `{ message, status: 409, code: "INSUFFICIENT_STOCK", variantId: 297, available: 0 }` (and
   `code: "VARIANT_INACTIVE"` for the deactivated case). Also localize it, or let the client render
   its own translated message from the code.
6. **Order lines have no image.** `items[].product` carries `id/slug/name/title` only, so an order
   history/confirmation view cannot show a thumbnail without N+1 product requests. Add
   `image` (first image URL) next to `title`.
7. **No idempotency.** A double click or a retried request creates a second order and decrements
   stock twice. Accept an `Idempotency-Key` header (or a `client_reference` field) and return the
   existing order for a repeated key.
8. **`DELETE /orders/{id}` does not restore stock.** Stock is decremented at checkout; deleting an
   order silently loses inventory. Restore stock on delete, or replace delete with
   `POST /orders/{id}/cancel` (already planned) that restocks and is allowed for the owner while
   `pending`/`processing`.
9. **No status transition rules.** `PUT /orders/{id}` accepts any valid status from any status
   (e.g. `delivered → pending`). Add an allowed-transition map.
10. **Auth-less browsing is still fine** — nothing else in the storefront depends on orders.

---

## 3. Frontend plan

### 3.1 API layer — `src/api/orders.js` (new)

```js
createOrder(items, lang)  // POST /orders?lang=…  { items: [{ product_variant_id, quantity }] }
getOrder(id, lang)        // GET  /orders/{id}?lang=…
getMyOrders(lang)         // GET  /me/orders — TODO(api), not registered yet
```

- Always send `{ product_variant_id, quantity }` (snake_case — the only snake_case body in the API).
- Never send prices, names, or images: the server ignores/rejects nothing but owns the money.
- Pass `lang` so `product.title` / `variant.color` come back localized.

### 3.2 Store — `src/stores/orders.js` (new)

State: `submitting`, `error`, `lastOrder`, `myOrders`, `loadingList`.

Actions:

- `place(cartLines, locale)` → maps `{ variantId, qty }` → `{ product_variant_id, quantity }`, calls
  `createOrder`, normalizes money with `Number(...)` for display only, clears the cart **only on
  201**, returns the order.
- `fetch(id, locale)` → `getOrder`, normalizes the same way.
- `loadMine(locale)` → calls the documented `/me/orders`, and on `404`/`NOT_FOUND` sets
  `listUnavailable` so the UI shows a translated "order history is coming soon" block
  (**TODO(api): `GET /me/orders`**). Never fabricate orders.
- Getters: `authRequired` (`error.status === 401`), `forbidden` (`403`), `conflict` (`409`),
  `total` from the server response.

### 3.3 Error matrix (drive the UI, not one generic error)

| Case | UI reaction |
|---|---|
| `401` | Sign-in block: "Sign in to place your order" + link to `/login`; **cart preserved** |
| `403` | "You don't have access to this order" (view only) |
| `409` | Conflict block: show the server sentence **plus** a translated line, `Refresh cart` button that reloads the catalog, trims quantities to live stock and lets the user retry |
| `422` | Map `errors` keys (`items.N.…`) back onto the matching cart line |
| `OFFLINE` / `SERVER` | Amber `ErrorState` + auto-retry (existing pattern) |
| other | Generic translated error + retry |

### 3.4 `/checkout` — `src/views/CheckoutView.vue` (new)

1. **Auth gate:** if `!auth.isAuthenticated`, render a translated sign-in prompt with a `/login`
   link and keep the cart. (Login page currently shows its own "coming soon" banner.)
2. **Review step:** cart lines (image, name, size, color swatch, qty stepper, line total), order
   total from `cart.total`, plus the server total once placed.
3. **Pre-flight:** on mount, refresh the catalog (`catalog.load({ force: true })`) and compare
   variant stock/price with the cart; clamp quantities and warn on price changes before submitting.
4. **Submit:** disabled + spinner while `submitting` (double-click guard until idempotency exists),
   `POST` with items only, clear cart on 201, then `router.push('/order/' + order.id)`.
5. **States:** skeleton while the pre-flight loads, empty-cart block, error blocks per §3.3.
6. Reuse `ErrorState.vue`; no new bespoke error markup.

### 3.5 `/order/:id` — `src/views/OrderView.vue` (new)

- Confirmation **and** history detail from one page: status badge, `totalAmount` from the server,
  lines with `unitPrice` / `lineTotal` snapshots, `createdAt`, customer name.
- `401` → sign-in prompt; `403` → "not your order"; `404` → not-found block; outage → amber retry.
- Never recompute the total locally — the server snapshot is the record of what was paid.

### 3.6 Cross-cutting changes

- **`src/api/client.js`:** the 401 interceptor currently redirects to `/login` for every request.
  Checkout needs the 401 to land on its own sign-in block instead of navigating away and losing the
  page. Add a per-request opt-out (e.g. `config.skipAuthRedirect = true`) used by `api/orders.js`
  and `api/auth.js`.
- **`src/api/auth.js`:** keep `/auth/*`, but make `getCurrentUser()` fall back to `/user`
  (`apiOrigin + '/api/user'`) because `/auth/me` is 404 today (**TODO(api)**). Guard the single
  `/user` route with the same envelope habit: it currently returns the bare user object, so
  normalization is needed.
- **`src/router/index.js`:** add `/checkout` (`name: 'checkout'`) and `/order/:id`
  (`name: 'order'`), both lazy-loaded; optionally a `meta.requiresAuth` guard that routes to
  `/login?redirect=…` only once auth exists.
- **`src/components/Navbar.vue`:** `checkout()` navigates to `/checkout` (keep the offline guard,
  drop `nav.checkoutSoon`), and add a session entry (user name + logout) once auth works.
- **`src/stores/auth.js`:** call `fetchUser()` on boot when a token/user exists so a stale
  `auth_user` cannot fake a session; a `401` from `/orders` must clear it.
- **Navbar cart badge** unchanged.

### 3.7 i18n (both `en.js` + `ar.js`, never hardcoded)

`checkout.title`, `checkout.review`, `checkout.placeOrder`, `checkout.placing`,
`checkout.signInRequired`, `checkout.signInHint`, `checkout.emptyCart`, `checkout.priceChanged`,
`checkout.stockChanged`, `checkout.total`, `checkout.items`,
`order.title`, `order.confirmation`, `order.number`, `order.status.*` (`pending`, `processing`,
`shipped`, `delivered`, `cancelled`), `order.placedAt`, `order.forbidden`, `order.notFound`,
`order.historyUnavailable`, `order.unitPrice`, `order.lineTotal`,
`errors.conflict`, `errors.unauthorized`.

Add new keys to **both** files and keep the `node /tmp/opencode/i18n_compile_test.mjs` check green
(escaping `@` and avoiding bare `|` in messages).

### 3.8 Docs / notes

- `Report.md`: orders status, new files, contract table, error matrix, known gaps.
- `AGENTS.md`: add “orders are authenticated + server-priced” rule (no client prices, cart cleared
  only after 201, 401 ≠ error toast).

---

## 4. Order of execution

1. `client.js` 401 opt-out + `api/orders.js` + `stores/orders.js` (testable without UI).
2. i18n keys (EN/AR) for checkout + order.
3. `CheckoutView` (+ route, Navbar link) with auth gate and the full error matrix.
4. `OrderView` (+ route).
5. Auth-session polish (fetchUser fallback, logout entry) — still blocked on `/auth/*`.
6. Order history page — **blocked** on `GET /me/orders`; ship the translated "coming soon" state.

## 5. Acceptance criteria

- Submitting with no token shows the sign-in block, keeps the cart, and never redirects away.
- Submitting with a valid token creates one order, clears the cart, and lands on `/order/{id}`
  showing the **server** total and price snapshots.
- A sold-out line produces the 409 block, refreshes stock, and lets the user retry without a
  reload; a 422 highlights the offending line.
- `/order/{id}` distinguishes 401 / 403 / 404 / outage.
- No prices are ever sent to the API; no total is computed locally for display after checkout.
- `node --check` + SFC compile + Tailwind + i18n compile checks pass.

## 6. Open product decisions

1. **Guest checkout?** Backend deliberately removed it (`user_id` is NOT NULL). Either keep
   "account required" or ask the backend to restore guest orders — this blocks all purchases until
   one is chosen.
2. **Delivery/payment fields** — needed before an order is fulfillable (§2.3).
3. **Cart after login** — confirm the cart should survive the login round-trip and auto-return to
   `/checkout` (`?redirect=`).
