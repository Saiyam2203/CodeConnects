import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { safeHref, safeImgSrc } from '../utils/safeUrl';

/**
 * MarkdownContent — safe Markdown renderer for user-generated content.
 *
 * Security (defense in depth, Markdown fully preserved):
 * - Raw HTML is NOT enabled (no rehype-raw), so embedded HTML/script
 *   tags are rendered as plain text, preventing stored XSS.
 * - Links use the shared safeHref allowlist (blocks javascript:/data:/
 *   vbscript: incl. whitespace-obfuscated variants) and open in a new
 *   tab with noopener/noreferrer.
 * - Images use the shared safeImgSrc allowlist (http(s), same-origin,
 *   raster data-URIs only), are lazy-loaded and constrained by CSS.
 *
 * Theming: styling lives in index.css (.markdown-content) and honours
 * [data-theme="dark"] via CSS variables. Code highlighting classes come
 * from rehype-highlight (highlight.js) and are themed in CSS.
 */
export default function MarkdownContent({ content, className = '' }) {
  if (!content) return null;

  return (
    <div className={`markdown-content ${className}`.trim()}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeHighlight]}
        // Do not allow raw HTML — ReactMarkdown escapes it by default.
        skipHtml={true}
        components={{
          // Open links safely in a new tab; block dangerous schemes.
          a({ href, children, ...props }) {
            return (
              <a href={safeHref(href)} target="_blank" rel="noopener noreferrer nofollow" {...props}>
                {children}
              </a>
            );
          },
          // Responsive, lazy images with validated src.
          img({ src, alt, ...props }) {
            const safeSrc = safeImgSrc(src);
            if (!safeSrc) return null;
            return (
              <img
                src={safeSrc}
                alt={alt || 'Attached image'}
                loading="lazy"
                referrerPolicy="no-referrer"
                {...props}
              />
            );
          },
          // Code: inline vs block is distinguished by parent <pre>.
          // rehype-highlight already adds language-* classes + hljs spans.
          code({ className, children, ...props }) {
            return (
              <code className={className} {...props}>
                {children}
              </code>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
