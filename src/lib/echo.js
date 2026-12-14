import Echo from 'laravel-echo';
import Pusher from 'pusher-js';

// ======= REVERB / ECHO CONNECTION =======
// One websocket to the Laravel Reverb server, used by the storefront for
// order-status updates. `pusher-js` is the transport (Reverb speaks the Pusher
// protocol) and `laravel-echo` is the thin client Laravel documents.
//
// Auth: the API issues Sanctum bearer tokens (localStorage['auth_token']), so
// private channels are authorized with a Bearer header against
// POST /api/v1/broadcasting/auth — the API counterpart of the panel's
// session-based /broadcasting/auth.
//
// Lifecycle: the connection is created by stores/orders.js when a customer is
// signed in and destroyed on logout, so no token is ever reused across users.
// Without VITE_REVERB_APP_KEY the app simply never opens a socket: the orders
// page still works (one fetch), it just cannot receive live updates.

const apiBase = (import.meta.env.VITE_API_URL || 'http://api.clothes.test/api/v1').replace(/\/+$/, '');
const scheme = import.meta.env.VITE_REVERB_SCHEME || 'http';
const port = Number(import.meta.env.VITE_REVERB_PORT || (scheme === 'https' ? 443 : 80));

// Export so the store can skip connecting (and the UI can hide "live" hints)
// when the deployment has no websocket server configured.
export const echoEnabled = Boolean(import.meta.env.VITE_REVERB_APP_KEY);

let echo = null;

/**
 * Open (or reuse) the Echo connection for a bearer token.
 *
 * A fresh instance is built per connect so the `Authorization` header always
 * matches the current session; Echo reads auth headers once at construction.
 */
export const connectEcho = (token) => {
  if (!echoEnabled || !token) return null;
  if (echo) return echo;

  echo = new Echo({
    broadcaster: 'reverb',
    Pusher,
    key: import.meta.env.VITE_REVERB_APP_KEY,
    wsHost: import.meta.env.VITE_REVERB_HOST || window.location.hostname,
    wsPort: port,
    wssPort: port,
    forceTLS: scheme === 'https',
    // Websockets only: no HTTP long-polling fallback (that would be a timer).
    enabledTransports: ['ws', 'wss'],
    // Full URL, not a path: the SPA runs on a different origin than the API.
    authEndpoint: `${apiBase}/broadcasting/auth`,
    auth: {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    },
  });

  return echo;
};

/**
 * Close the socket and forget the instance (logout / user switch).
 */
export const disconnectEcho = () => {
  if (!echo) return;

  try {
    echo.disconnect();
  } finally {
    echo = null;
  }
};

/**
 * The current client, if a customer is signed in. `null` when Echo is disabled
 * or not connected yet.
 */
export const currentEcho = () => echo;
