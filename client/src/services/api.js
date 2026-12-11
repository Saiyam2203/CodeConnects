import axios from 'axios';

// Auth now flows via HttpOnly cookies (cc_access / cc_refresh) that the
// browser attaches automatically — same-origin in dev (vite proxy) and in
// Docker (nginx proxy) — so no token is stored in or read from JavaScript.
//
// Default is the relative `/api`, which is what same-origin deployments want.
// Split hosting (SPA on one domain, API on another) sets VITE_API_URL to an
// absolute URL at build time, e.g. https://api.example.com/api — and must also
// set COOKIE_SAMESITE=none on the server so the browser sends the cookies.
const baseURL = import.meta.env.VITE_API_URL || '/api';

const api = axios.create({
  baseURL,
  headers: {
    'Content-Type': 'application/json'
  },
  withCredentials: true
});

// Endpoints that must never trigger a refresh attempt (would loop or be
// pointless: these calls carry no usable session by definition).
const SKIP_REFRESH = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout'];

// Single-flight refresh: concurrent 401s share one POST /auth/refresh
// instead of stampeding rotation (which would look like token reuse).
let refreshPromise = null;

function tryRefresh() {
  if (!refreshPromise) {
    refreshPromise = api.post('/auth/refresh').finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

// Response interceptor — silent refresh-and-retry on expired access tokens.
// On unrecoverable 401s (no/invalid session) it emits `cc:auth-failed` and
// lets AuthContext clear state; ProtectedLayout then routes to /login.
// There is deliberately NO window.location redirect here so public pages
// (e.g. the landing page calling /auth/me while logged out) keep working.
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config || {};
    const url = typeof original.url === 'string' ? original.url : '';
    const isAuthCall = SKIP_REFRESH.some((p) => url.includes(p));

    if (error.response?.status === 401 && !original._retry && !isAuthCall) {
      original._retry = true;
      try {
        await tryRefresh();
        return api(original);
      } catch (refreshError) {
        window.dispatchEvent(new Event('cc:auth-failed'));
        return Promise.reject(error);
      }
    }
    if (error.response?.status === 401 && !isAuthCall) {
      window.dispatchEvent(new Event('cc:auth-failed'));
    }
    return Promise.reject(error);
  }
);

export default api;
