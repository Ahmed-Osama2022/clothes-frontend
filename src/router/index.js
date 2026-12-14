import { createRouter, createWebHistory } from 'vue-router';
import NProgress from 'nprogress';
import { useAuthStore } from '../stores/auth';
import HomeView from '../views/HomeView.vue';
import NotFoundView from '../views/NotFoundView.vue';

// ======= ROUTE-LEVEL LOADING BAR =======
// NProgress shows a slim top progress bar while the router resolves the next
// route (covers lazy-route loads like /shop, /product/:slug). Skeleton
// placeholders handle in-page async data (see AGENTS.md -> Loading states).
// Show a clean bar only — no spinner — and let the bar finish instantly on
// no-op navigations.
NProgress.configure({ showSpinner: false, trickleSpeed: 120, minimum: 0.1 });

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  // ======= SCROLL BEHAVIOUR =======
  // New route -> top of the page; browser back/forward -> restore the position;
  // in-page hash (e.g. the footer's `/about#contact` link) -> scroll to that
  // section, offset so the sticky navbar does not cover its heading.
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition;
    if (to.hash) return { el: to.hash, top: 96, behavior: 'smooth' };
    return { top: 0 };
  },
  routes: [
    {
      path: '/',
      name: 'home',
      component: HomeView,
    },
    {
      path: '/about',
      name: 'about',
      component: () => import('../views/AboutView.vue'),
    },
    // Full catalog / shop page
    {
      path: '/shop',
      name: 'shop',
      component: () => import('../views/ShopView.vue'),
    },
    // Single product detail page, e.g. /product/classic-white-tee
    // The API binds products by slug (GET /products/{slug}), not numeric id.
    {
      path: '/product/:slug',
      name: 'product',
      component: () => import('../views/ProductView.vue'),
    },
    // Category listing pages, e.g. /category/best-sellers
    {
      path: '/category/:slug',
      name: 'category',
      component: () => import('../views/CategoryView.vue'),
    },
    // Auth pages (realtime validation + toasts, Sanctum-ready)
    {
      path: '/login',
      name: 'login',
      component: () => import('../views/LoginView.vue'),
    },
    {
      path: '/register',
      name: 'register',
      component: () => import('../views/RegisterView.vue'),
    },
    // Checkout — guests may fill the cart, but placing the order needs an
    // account (POST /orders is auth:sanctum). The guard below sends guests to
    // /login?redirect=/checkout and LoginView returns them here.
    {
      path: '/checkout',
      name: 'checkout',
      component: () => import('../views/CheckoutView.vue'),
      meta: { requiresAuth: true },
    },
    // Customer order history — the small "where is my order?" page. The API
    // scopes GET /orders to the signed-in customer; live status changes arrive
    // over Reverb (src/stores/orders.js).
    {
      path: '/orders',
      name: 'orders',
      component: () => import('../views/OrdersView.vue'),
      meta: { requiresAuth: true },
    },
    // One receipt (photos, line snapshots, totals, progress). Same auth rule:
    // the API only returns the caller's own order (404/403 otherwise).
    {
      path: '/orders/:id',
      name: 'order-detail',
      component: () => import('../views/OrderDetailView.vue'),
      meta: { requiresAuth: true },
    },
    // For error page 404
    {
      path: '/:catchAll(.*)',
      name: 'not-found',
      component: NotFoundView,
    },
  ],
});

// Start the bar on every navigation beginning; finish it once resolved/aborted.
// Two auth rules live here:
//  * signed-in shoppers never see /login or /register (the navbar shows the
//    account greeting + logout instead), so a direct visit goes home;
//  * routes marked `requiresAuth` (checkout) send guests to the login page and
//    remember where they were going, so signing in returns them there intact.
router.beforeEach((to) => {
  NProgress.start();
  const auth = useAuthStore();

  if (['login', 'register'].includes(to.name) && auth.isAuthenticated) {
    return { name: 'home', replace: true };
  }

  if (to.meta.requiresAuth && !auth.isAuthenticated) {
    return { name: 'login', query: { redirect: to.fullPath }, replace: true };
  }
});

router.afterEach(() => {
  NProgress.done();
});

router.onError(() => {
  NProgress.done();
});

export default router;
