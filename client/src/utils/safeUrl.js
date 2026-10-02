/**
 * Shared URL allowlists for user-generated content.
 * Single source of truth used by MarkdownContent, ProjectCard, ProfilePage,
 * so every place that renders a user-supplied URL enforces the same policy.
 */

const DANGEROUS_SCHEMES = /^(javascript|data|vbscript|file|blob):/i;

/**
 * Safe href for <a> tags. Allows http(s), mailto, same-origin paths and
 * in-page anchors; everything else (incl. sneaky `java\tscript:` variants
 * with whitespace/control chars) falls back to `fallback`.
 */
export function safeHref(href, fallback = '#') {
  if (typeof href !== 'string') return fallback;
  // Strip ASCII whitespace/control chars so `java\tscript:` can't sneak past.
  const v = href.replace(/[\u0000-\u0020]+/g, '').trim();
  if (!v) return fallback;
  if (DANGEROUS_SCHEMES.test(v)) return fallback;
  if (/^(https?:\/\/|mailto:)/i.test(v)) return href.trim();
  if (v.startsWith('/') || v.startsWith('#')) return v;
  return fallback;
}

/**
 * Safe src for <img> tags. Allows http(s), same-origin paths and raster
 * data-URIs only. SVG/data-HTML/blob schemes are blocked: even though
 * <img>-loaded resources don't execute scripts, the strict policy costs
 * nothing and removes a whole class of bypasses.
 */
export function safeImgSrc(src) {
  if (typeof src !== 'string') return '';
  const v = src.replace(/[\u0000-\u0020]+/g, '').trim();
  if (!v) return '';
  if (/^(https?:\/\/)/i.test(v)) return src.trim();
  if (v.startsWith('/')) return v;
  if (/^data:image\/(png|jpe?g|gif|webp);base64,/i.test(v)) return v;
  return '';
}
