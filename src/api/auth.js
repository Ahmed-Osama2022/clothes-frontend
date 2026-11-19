import { i18n } from '../i18n';
import api from './client';

// ======= AUTH ENDPOINTS (Laravel Sanctum bearer tokens) =======
// Backend contract — routes/api.php -> AuthController:
//   POST /auth/register  { name, email, password, password_confirmation, device_name? } -> 201
//   POST /auth/login     { email, password, device_name? }                              -> 200
//   POST /auth/logout    Authorization: Bearer <token>                                  -> 204
//   GET  /auth/me        Authorization: Bearer <token>                                  -> 200
//
// Success body: { data: { user, token, tokenType: "Bearer" } }
// Error bodies: 422 { message, errors: { field: [msg] } }   (validation)
//               401 { message, status }                     (invalid credentials)
//               429 { success: false, message, status }     (throttle: 6/min per IP)
//
// Tokens are stateless: no CSRF cookie and no session, so the SPA only stores the
// token and the axios interceptor sends it back as `Authorization: Bearer ...`.
// `?lang=` makes Laravel answer in the active language (SetLocale middleware),
// which is why every message can be displayed exactly as received.
const DEVICE_NAME = 'storefront-web';
const lang = () => i18n.global.locale.value;
const localeParams = () => ({ params: { lang: lang() } });

// The API wraps payloads in `{ data }` and the axios interceptor already returns
// the HTTP body, so unwrap one level here: callers get `{ user, token, tokenType }`.
const unwrap = (body) => body?.data ?? body;

export const register = async (payload) =>
  unwrap(await api.post('/auth/register', { ...payload, device_name: DEVICE_NAME }, localeParams()));

export const login = async (credentials) =>
  unwrap(await api.post('/auth/login', { ...credentials, device_name: DEVICE_NAME }, localeParams()));

export const logout = () => api.post('/auth/logout', null, localeParams());

export const getCurrentUser = async () => unwrap(await api.get('/auth/me', localeParams()));
