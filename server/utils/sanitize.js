/**
 * Server-side sanitization helpers for user-generated content.
 *
 * Strategy (fits the Markdown architecture):
 * - Markdown bodies (posts, comments, bios, project descriptions) are stored
 *   byte-identical so code samples containing e.g. `<script>` keep working.
 *   The render boundary is the React client (`MarkdownContent`), which never
 *   enables raw HTML and allowlists link/image URLs — so stored markup can
 *   never execute. Stripping tags server-side would corrupt legitimate code
 *   blocks, so it is deliberately NOT done here.
 * - URL fields that ARE rendered into `href`/`src` attributes
 *   (github/live/linkedin links, images) are allowlisted here instead:
 *   only http(s) URLs (and same-origin /uploads paths for images) survive.
 */

const HTTP_URL = /^https?:\/\/.+/i;
const MAX_URL_LEN = 500;

function isHttpUrl(value) {
  return typeof value === 'string' && HTTP_URL.test(value.trim());
}

/**
 * Clean an outbound link field (github_url, live_url, linkedin_url).
 * Returns:
 * - null       → field absent/empty (store NULL)
 * - string     → safe http(s) URL, trimmed + length-capped
 * - undefined  → field present but dangerous (caller must reject with 400)
 */
function cleanLinkUrl(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string') return undefined;
  const v = value.trim().slice(0, MAX_URL_LEN);
  if (!v) return null;
  return HTTP_URL.test(v) ? v : undefined;
}

/** Cap free-text fields to sane lengths (DB columns are bounded). */
function cleanText(value, maxLen) {
  if (value === null || value === undefined) return null;
  const v = String(value).slice(0, maxLen);
  return v || null;
}

module.exports = { isHttpUrl, cleanLinkUrl, cleanText, MAX_URL_LEN };
