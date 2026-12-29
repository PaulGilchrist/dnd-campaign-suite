import DOMPurify from 'dompurify';
import { marked } from 'marked';

/**
 * Sanitizes HTML content to prevent XSS attacks while allowing safe HTML elements
 * commonly used in D&D character descriptions.
 *
 * Allowed elements include:
 * - Text formatting: b, strong, i, em, u, s, small, sub, sup, mark, code, span
 * - Lists: ul, ol, li
 * - Tables: table, thead, tbody, tfoot, tr, th, td, caption, col, colgroup
 * - Block elements: p, div, blockquote, pre, hr, br
 * - Links: a
 * - Headings: h1, h2, h3, h4, h5, h6
 * - Details/Summary: details, summary
 */
const allowedTags = [
     // Text formatting
     'b', 'strong', 'i', 'em', 'u', 's', 'small', 'sub', 'sup', 'mark', 'code', 'span',
     // Lists
     'ul', 'ol', 'li',
     // Tables
     'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'col', 'colgroup',
     // Block elements
     'p', 'div', 'blockquote', 'pre', 'hr', 'br',
     // Links
     'a',
     // Headings
     'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
     // Details/Summary
     'details', 'summary',
];

/**
 * Sanitizes HTML content using DOMPurify with a permissive but safe configuration.
 *
 * @param {string} html - The HTML string to sanitize
 * @returns {string} The sanitized HTML string
 */
export function sanitizeHtml(html) {
    if (!html || typeof html !== 'string') {
        return '';
    }

    return DOMPurify.sanitize(html, {
        ALLOWED_TAGS: allowedTags,
        ALLOWED_ATTR: [
             // For links
             'href', 'title', 'target', 'rel',
             // For spans and other elements
             'class', 'style',
         ],
         // data-* attributes pass via DOMPurify's ALLOW_DATA_ATTR default (true) —
         // the retired ADD_ATTR:['data-*'] entry was inert (ADD_ATTR has no wildcard
         // support; fix#336S / #1545, sanitize.test.js owns data-attr bytes).
    });
}

/**
 * Converts an HTML description (e.g. a magic item's catalog text, which
 * ships as `<p>…</p>` markup) to plain text for free-text fields (chest
 * loot rows, party-item description). Paragraph and line-break structure
 * is preserved as blank lines / newlines, then EVERY tag is stripped via
 * DOMPurify with an empty allow-list — the strictest configuration the
 * library offers, so no markup can survive into the stored text.
 *
 * @param {string} html - HTML text to flatten
 * @returns {string} plain text, or '' for non-string/empty input
 */
export function htmlToPlainText(html) {
    if (!html || typeof html !== 'string') {
        return '';
    }
    // Block-level closers become paragraph/line breaks BEFORE the strip,
    // so `<p>a</p><p>b</p>` reads as two paragraphs, not "ab".
    const spaced = html
        .replace(/<\s*br\s*\/?\s*>/gi, '\n')
        .replace(/<\s*\/\s*p\s*>/gi, '\n\n')
        .replace(/<\s*\/\s*(?:div|h[1-6]|li|tr)\s*>/gi, '\n');
    // RETURN_DOM + textContent (not the string form): the string output
    // RE-ESCAPES entities (`&amp;` stays `&amp;`), which would store the
    // literal entity in the description. textContent decodes them — and
    // with ALLOWED_TAGS: [] no markup can survive into it. The node is
    // detached and inert (never attached to the document).
    const node = DOMPurify.sanitize(spaced, {
        ALLOWED_TAGS: [],
        ALLOWED_ATTR: [],
        RETURN_DOM: true,
    });
    const text = node && typeof node.textContent === 'string' ? node.textContent : '';
    return text
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/**
 * Converts markdown to safe HTML.
 * Parses markdown using `marked.parse()`, then sanitizes the result.
 *
 * @param {string} markdown - The markdown string to convert
 * @returns {string} The safe HTML string, or empty string for invalid input or on error
 */
export function renderMarkdown(markdown) {
    if (!markdown || typeof markdown !== 'string') {
        return '';
    }

    try {
        const html = marked.parse(markdown);
        return sanitizeHtml(html);
    } catch {
        return '';
    }
}

/**
 * Converts inline markdown to safe HTML, without block-level wrappers like <p>.
 * Uses `marked.parseInline()` for inline rendering (bold, italic, links, etc.).
 * Useful for rendering markdown inline with surrounding text (e.g., next to a name label).
 *
 * @param {string} markdown - The inline markdown string to convert
 * @returns {string} The safe HTML string, or empty string for invalid input or on error
 */
export function renderMarkdownInline(markdown) {
    if (!markdown || typeof markdown !== 'string') {
        return '';
    }

    try {
        const html = marked.parseInline(markdown);
        return sanitizeHtml(html);
    } catch {
        return '';
    }
}

