import { clip, collapseWhitespace } from '../util/strings.js';
import { parseUrl } from '../util/url.js';

/**
 * Escape text for HTML element content and for double- or single-quoted attributes.
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/**
 * The normalized form of an http or https URL, or null for anything else
 * (javascript:, data:, relative references, garbage). This is the only gate a
 * string passes before it may become a link.
 * @param {unknown} value
 * @returns {string|null}
 */
export function safeHttpUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  const url = parseUrl(value);
  return url !== null && (url.protocol === 'http:' || url.protocol === 'https:') ? url.href : null;
}

/** Marks a string as HTML that is already safe, so `html` does not escape it again. */
class SafeHtml {
  /** @param {string} value */
  constructor(value) {
    this.value = value;
  }

  toString() {
    return this.value;
  }
}

/**
 * Insert trusted markup, such as the stylesheet, without escaping.
 * @param {string} value
 * @returns {SafeHtml}
 */
export function raw(value) {
  return new SafeHtml(value);
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function interpolate(value) {
  if (value instanceof SafeHtml) return value.value;
  if (Array.isArray(value)) return value.map(interpolate).join('');
  if (value === null || value === undefined || value === false) return '';
  return escapeHtml(value);
}

/**
 * Tagged template for HTML. Every interpolated value is escaped with
 * `escapeHtml` unless it is the result of another `html` call (or `raw`), so
 * forgetting to escape is not possible. Arrays are joined; null, undefined and
 * false render nothing.
 * @param {TemplateStringsArray} strings
 * @param {...unknown} values
 * @returns {SafeHtml}
 */
export function html(strings, ...values) {
  let out = strings[0];
  values.forEach((value, index) => {
    out += interpolate(value) + strings[index + 1];
  });
  return new SafeHtml(out);
}

/**
 * Plain text for a Markdown paragraph, list item or table cell: whitespace is
 * collapsed to one line and characters that Markdown would interpret are escaped.
 * `<` becomes an entity so no tag can start, which also leaves a later `>` inert.
 * @param {unknown} value
 * @returns {string}
 */
export function mdText(value) {
  return collapseWhitespace(String(value))
    .replace(/[\\`*_[\]|~]/g, '\\$&')
    .replace(/</g, '&lt;')
    // GitHub-flavored Markdown turns a bare e-mail address into a mailto: link; an escaped @ stays text.
    .replace(/@/g, '\\@')
    .replace(/^([#+=>-])/, '\\$1')
    .replace(/^(\d+)([.)])/, '$1\\$2');
}

/**
 * One code span. The fence is longer than any backtick run inside the text, so
 * the text cannot end the span.
 * @param {string} text
 * @returns {string}
 */
function codeSpan(text) {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  const padded = text.startsWith('`') || text.endsWith('`') ? ` ${text} ` : text;
  return `${fence}${padded}${fence}`;
}

/**
 * Inline code. The fence is longer than any backtick run inside the value, so
 * the value cannot end the span. In a table cell a pipe is escaped as `\|`.
 * Renderers disagree on a pipe that follows backslashes: GitHub's renderer and
 * markdown-it take the backslash before the pipe as its escape, marked and
 * micromark's table extension (remark-gfm) count the backslashes and read
 * `\\|` as an escaped backslash and a cell boundary. So a pipe after an odd run
 * of backslashes is written outside the span as `&#124;` (a table row is split
 * into cells before entities are read), with the span closed before it and
 * reopened after it. Tried on 2026-11-29 with GitHub's renderer, marked
 * 15.0.12, markdown-it 14.1.0 and micromark-extension-gfm-table 2.1.1.
 * @param {unknown} value
 * @param {boolean} [inCell]
 * @returns {string}
 */
export function mdCode(value, inCell = false) {
  const text = collapseWhitespace(String(value));
  if (text === '') return '';
  if (!inCell) return codeSpan(text);
  let out = '';
  let span = '';
  let slashes = 0;
  for (const char of text) {
    if (char !== '|') {
      span += char;
      slashes = char === '\\' ? slashes + 1 : 0;
      continue;
    }
    if (slashes % 2 === 0) {
      span += '\\|';
    } else {
      out += `${codeSpan(span)}&#124;`;
      span = '';
    }
    slashes = 0;
  }
  return span === '' ? out : out + codeSpan(span);
}

/**
 * A URL for Markdown: an autolink for http and https URLs, inline code for
 * anything else, so only http and https URLs ever become links.
 * @param {unknown} value
 * @param {boolean} [inCell]
 * @returns {string}
 */
export function mdUrl(value, inCell = false) {
  const href = safeHttpUrl(value);
  if (href === null || /[<>\s]/.test(href)) return mdCode(clip(String(value), 300), inCell);
  return `<${href.replace(/\|/g, '%7C')}>`;
}
