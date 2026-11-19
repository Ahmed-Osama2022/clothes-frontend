import { defineStore } from 'pinia';
import * as authApi from '../api/auth';

// ======= AUTH STORE (Pinia + Sanctum bearer tokens) =======
// TOKEN STRATEGY
//  * The backend issues a stateless personal access token on register/login:
//    `{ data: { user, token, tokenType: "Bearer" } }` (src/api/auth.js unwraps it).
//  * The token lives in localStorage['auth_token'] — the axios request
//    interceptor (src/api/client.js) attaches it as `Authorization: Bearer ...`.
//    It is XSS-readable; that is the trade-off of token auth vs Sanctum SPA
//    cookies, which this API does not offer.
//  * The user object is mirrored to localStorage['auth_user'] so a reload keeps
//    the session without an extra `/auth/me` round-trip.
//  * Logout revokes THAT token server-side (other devices stay signed in).
const TOKEN_KEY = 'auth_token';
const USER_KEY = 'auth_user';

const persistUser = (user) => localStorage.setItem(USER_KEY, JSON.stringify(user));
const readUser = () => {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) || 'null');
  } catch {
    return null;
  }
};

export const useAuthStore = defineStore('auth', {
  state: () => ({
    // A stored user without a stored token is useless (every protected call
    // would 401), so the pair is validated together on boot.
    user: localStorage.getItem(TOKEN_KEY) ? readUser() : null,
  }),
  getters: {
    isAuthenticated: (state) => Boolean(state.user),
    userName: (state) => state.user?.name || state.user?.email || '',
    // First word only — used by the navbar greeting.
    firstName: (state) => (state.user?.name || state.user?.email || '').split(' ')[0],
  },
  actions: {
    // POST /auth/login -> 200 { user, token, tokenType }
    async login(credentials) {
      const payload = await authApi.login(credentials);
      this.hydrate(payload);
      return this.user;
    },
    // POST /auth/register -> 201 { user, token, tokenType }
    // The backend signs the new account in immediately, so no second request.
    async register(payload) {
      const data = await authApi.register(payload);
      this.hydrate(data);
      return this.user;
    },
    // Re-reads the caller from the API (GET /auth/me) — used when the local
    // snapshot may be outdated (roles/name changed server-side).
    async fetchUser() {
      const user = await authApi.getCurrentUser();
      this.setUser(user);
      return user;
    },
    // POST /auth/logout revokes the current token; the local session is cleared
    // even if the call fails, otherwise the UI would stay "signed in" forever.
    async logout() {
      try {
        await authApi.logout();
      } finally {
        this.clearSession();
      }
    },
    // Accepts the unwrapped `{ user, token }` payload from src/api/auth.js.
    hydrate(payload = {}) {
      if (payload.token) localStorage.setItem(TOKEN_KEY, payload.token);
      this.setUser(payload.user ?? null);
    },
    setUser(user) {
      this.user = user;
      if (user) persistUser(user);
    },
    clearSession() {
      this.user = null;
      localStorage.removeItem(USER_KEY);
      localStorage.removeItem(TOKEN_KEY);
    },
  },
});
