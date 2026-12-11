/**
 * Origin validation shared by the CORS middleware and the Socket.IO handshake.
 *
 * Two kinds of origin are accepted:
 *   1. Anything listed in CORS_ORIGIN (comma-separated) — used for split
 *      hosting, where the SPA lives on a different domain than the API.
 *   2. Same-host origins — the browser's Origin matches the Host of the request
 *      being served. This is the normal single-container deployment
 *      (`docker-compose.prod.yml`, Render, Koyeb, Fly, a VPS behind Caddy),
 *      where the SPA and API share one public URL. It means a platform-assigned
 *      domain (https://codeconnects.onrender.com) and a custom domain both work
 *      without editing CORS_ORIGIN, while cross-site requests still don't.
 *
 * The Host header cannot be forged into an origin bypass: a cross-site page
 * cannot set another site's Origin, so the comparison only ever allows the
 * domain the request was actually sent to.
 */

/** Parse a `CORS_ORIGIN` value ("https://a.com, https://b.com") into a list. */
function parseAllowedOrigins(value) {
  return String(value || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function isAllowedOrigin(origin, hostHeader, allowedOrigins = []) {
  // No Origin header: curl, health checks, server-to-server, same-origin GETs.
  if (!origin) return true;
  if (allowedOrigins.includes(origin)) return true;
  if (!hostHeader) return false;
  try {
    return new URL(origin).host === hostHeader;
  } catch {
    return false; // malformed Origin (e.g. "null")
  }
}

module.exports = { parseAllowedOrigins, isAllowedOrigin };
