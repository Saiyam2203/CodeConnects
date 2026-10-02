/**
 * Auth cookie configuration.
 *
 * - cc_access:  short-lived JWT (default 15 min), HttpOnly.
 * - cc_refresh: long-lived opaque token (default 7 days), HttpOnly.
 * - SameSite=Lax (default): the app is same-origin in both dev (vite proxy)
 *   and Docker (nginx proxy), so Lax CSRF protection costs nothing.
 * - Secure: on in production (HTTPS) unless COOKIE_SECURE=false; off for
 *   local http://localhost development unless COOKIE_SECURE=true.
 */

const ACCESS_COOKIE = 'cc_access';
const REFRESH_COOKIE = 'cc_refresh';

function accessTtlMs() {
  const minutes = Number(process.env.ACCESS_TOKEN_TTL_MIN) || 15;
  return minutes * 60 * 1000;
}

function refreshTtlMs() {
  const days = Number(process.env.REFRESH_TOKEN_TTL_DAYS) || 7;
  return days * 24 * 60 * 60 * 1000;
}

function baseOptions() {
  const isProd = process.env.NODE_ENV === 'production';
  let secure;
  if (process.env.COOKIE_SECURE === 'true') secure = true;
  else if (process.env.COOKIE_SECURE === 'false') secure = false;
  else secure = isProd;

  let sameSite = String(process.env.COOKIE_SAMESITE || 'lax').toLowerCase();
  if (!['strict', 'lax', 'none'].includes(sameSite)) sameSite = 'lax';
  // SameSite=None is rejected by browsers without Secure.
  if (sameSite === 'none') secure = true;

  return { httpOnly: true, secure, sameSite, path: '/' };
}

function accessCookieOptions() {
  return { ...baseOptions(), maxAge: accessTtlMs() };
}

function refreshCookieOptions() {
  return { ...baseOptions(), maxAge: refreshTtlMs() };
}

/** Options for res.clearCookie — must match path/sameSite/secure to delete. */
function clearCookieOptions() {
  return baseOptions();
}

module.exports = {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  accessTtlMs,
  refreshTtlMs,
  accessCookieOptions,
  refreshCookieOptions,
  clearCookieOptions,
};
