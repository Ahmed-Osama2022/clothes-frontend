<script setup>
import { onMounted, onUnmounted } from 'vue';
import AOS from 'aos';
import 'aos/dist/aos.css';
import Navbar from './components/Navbar.vue';
import Footer from './components/Footer.vue';
import ConnectivityBanner from './components/ConnectivityBanner.vue';
import OrderStatusBar from './components/OrderStatusBar.vue';
import NotificationPrompt from './components/NotificationPrompt.vue';
import ToastContainer from './components/ToastContainer.vue';
import router from './router';

let onRouterChange = null;

onMounted(() => {
  AOS.init({
    once: true,
    duration: 800,
    easing: 'ease-out-cubic',
    offset: 80,
    // ======= RESPONSIVE SAFETY =======
    // Disable AOS below md (768px): on small screens animations are
    // skipped so elements never sit at opacity:0 and the layout never
    // overflows from translateX offsets. Desktop keeps the animations.
    disable: () => window.innerWidth < 768,
  });
  // ======= FIRST-LOAD SAFETY NET =======
  // HomeView (and every data-aos section inside it) mounts through the
  // async router-view — which can complete AFTER AOS.init above. Once the
  // router has resolved the initial navigation, force AOS to re-scan and
  // reveal everything that is currently in view. Without this, sections that
  // mounted late keep [data-aos] + opacity:0 (from the AOS package CSS) and
  // the first load shows a white page.
  router.isReady().then(() => {
    AOS.refreshHard();
    onRouterChange = () => AOS.refresh();
    router.afterEach(onRouterChange);
  });
});

onUnmounted(() => {
  if (onRouterChange) {
    router.off('afterEach', onRouterChange);
  }
});
</script>

<template>
  <!-- ======= GLOBAL APP LAYOUT =======
       Everything here shows on every page.
       - Navbar is the site-wide header (edit it in components/Navbar.vue)
       - ConnectivityBanner appears only when the API refresh fails and the
         last-good catalog is being shown (degraded mode, never fake data)
       - OrderStatusBar is the signed-in customer's slim order strip (live
         status over Reverb; hidden for guests / customers without orders)
       - NotificationPrompt asks the signed-in customer to enable browser
         notifications (shown until answered; re-asked after each sign-in)
       - router-view renders the page for the current route
       - Footer is the site-wide footer (components/Footer.vue). The flex column
         + `mt-auto` on the footer keeps it at the bottom of the viewport on
         short pages without position:fixed overlaying content. -->
  <div class="flex min-h-screen flex-col bg-snow-100">
    <Navbar />
    <ConnectivityBanner />
    <OrderStatusBar />
    <NotificationPrompt />
    <router-view />
    <!-- ======= SITE FOOTER (every route) ======= -->
    <Footer />
    <!-- ======= GLOBAL TOASTS =======
         Renders success/error notifications from stores/toast.js. -->
    <ToastContainer />
  </div>
</template>

<style>
/* ======= AOS MOBILE SAFETY NET =======
   Below md (768px) AOS is disabled in AOS.init (see script block), which means
   it only strips data-aos attributes from elements that existed at init time.
   First-load async sections that mount later keep their data-aos attribute and
   the AOS package CSS would hold them at opacity:0 forever. This override is
   THE guarantee that small screens never show hidden content: force every
   data-aos element visible (no transform/opacity hiding) on <768px. Above that
   (tablets/desktop) AOS is active and handles reveal through its own logic. */
@media (max-width: 767.98px) {
  [data-aos] {
    opacity: 1 !important;
    transform: none !important;
  }
}

/* ======= NPROGRESS ROUTE BAR THEME =======
   Theme the slim top progress bar to the shop purple (primary-600). Spinner is
   already off (configured in src/router/index.js). */
#nprogress .bar {
  background: #9333ea;
}

#nprogress .peg {
  box-shadow:
    0 0 10px #9333ea,
    0 0 5px #9333ea;
}
</style>
