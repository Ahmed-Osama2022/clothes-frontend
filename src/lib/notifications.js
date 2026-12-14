// ======= BROWSER NOTIFICATIONS (Notification API) =======
// The storefront gets status pushes over Reverb while a customer is signed in
// (src/stores/orders.js). A toast only helps when the tab is visible, so this
// module turns the same push into a real OS notification — the kind that shows
// up on the desktop/bottom of the screen even when the browser window is behind
// another app.
//
// Scope, on purpose:
//   * No service worker and no web-push/VAPID keys. Those are required to reach
//     a customer whose tab is CLOSED; that is a bigger feature (backend
//     subscription endpoints + push service) and is documented, not built here.
//   * With the tab open (even in the background) `new Notification()` works,
//     which covers the "I'm browsing the shop while my order ships" case.
//
// Mobile note: Chrome on Android throws when constructing `Notification`
// directly (it only supports notifications from a service worker). Every call is
// therefore wrapped in try/catch — the toast still fires, nothing breaks.

const isBrowser = () => typeof window !== 'undefined';

/**
 * 'unsupported' | 'default' | 'granted' | 'denied'
 *
 * `default` means "never asked" — that is the only state where a prompt is
 * useful; `denied` cannot be re-prompted from JS (the customer has to change
 * the browser's site settings), so the UI must stop asking.
 */
export const permissionState = () => {
  if (!isBrowser() || !('Notification' in window)) return 'unsupported';

  return Notification.permission;
};

export const isSupported = () => permissionState() !== 'unsupported';

/**
 * Ask the browser for permission. Must be called from a user gesture (the
 * "Enable" button) or browsers reject the prompt silently.
 *
 * Resolves to the resulting permission state; never rejects.
 */
export const requestPermission = async () => {
  if (!isSupported()) return 'unsupported';

  if (Notification.permission !== 'default') return Notification.permission;

  try {
    return await Notification.requestPermission();
  } catch {
    // Older browsers expose the callback form only — treat as still undecided.
    return 'default';
  }
};

/**
 * Show one OS notification.
 *
 * @param {object} options
 * @param {string} options.title              headline (translated by the caller)
 * @param {string} [options.body]             second line
 * @param {string} [options.tag]              notifications sharing a tag replace
 *                                            each other, so three status changes
 *                                            on one order leave one bubble
 * @param {string} [options.icon='/favicon.ico']
 * @param {string} [options.url]              in-app path to open on click
 * @returns {Notification|null} null when suppressed (unsupported/denied/threw)
 */
export const showNotification = ({ title, body, tag, icon = '/favicon.ico', url } = {}) => {
  if (permissionState() !== 'granted') return null;

  let notification;
  try {
    notification = new Notification(title, {
      body,
      tag,
      icon,
      // Keep it on screen long enough to be read when the window is behind
      // another app; browsers that ignore this just use their default.
      requireInteraction: false,
    });
  } catch {
    // Android Chrome (no service worker) and locked-down browsers land here.
    return null;
  }

  if (url) {
    notification.onclick = () => {
      // Focus the shop tab if it exists, then open the receipt. The router is
      // imported dynamically because lib/ is loaded from stores that are loaded
      // from views — a static import would create a cycle.
      window.focus();
      notification.close();
      import('../router')
        .then(({ default: router }) => {
          if (router.currentRoute.value.fullPath !== url) router.push(url);
        })
        .catch(() => window.location.assign(url));
    };
  }

  return notification;
};
