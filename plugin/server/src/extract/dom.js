// Small read-only helpers over the parse5 default tree. Pure.

import { LIMITS } from '../config.js';
import { clip } from '../util/strings.js';
import { MAX_HOST_LETTERS, MAX_URL_LENGTH, parseUrl } from '../util/url.js';
import { UNSPACED } from '../util/words.js';
import { parseStyle } from './inline-style.js';

export const HTML_NS = 'http://www.w3.org/1999/xhtml';
export const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Minimal view of a parse5 node; only the fields this module reads.
 * @typedef {Object} DomNode
 * @property {string} nodeName
 * @property {string} [tagName]
 * @property {string} [namespaceURI]
 * @property {{name: string, value: string}[]} [attrs]
 * @property {DomNode[]} [childNodes]
 * @property {DomNode|null} [parentNode]
 * @property {string} [value]   Text of a text node.
 * @property {string} [data]    Text of a comment node.
 * @property {DomNode} [content]  The inert contents of a `<template>`.
 * @property {{startLine: number, endOffset?: number}|null} [sourceCodeLocation]
 */

/** Elements whose text never contributes to anchor text, headings, titles or names. */
export const NON_TEXT_ELEMENTS = new Set(['script', 'style', 'template', 'noscript']);

/**
 * The line break and the elements that the style sheet of the HTML standard (its section on rendering) lays out as a
 * block, a list item or a part of a table: words on their two sides are two words. Any other element, a custom one too,
 * is inline. The visible text of a page (html.js) is read by a coarser list, which its stored word counts and hashes rest on.
 */
const DIVIDES_WORDS = new Set([
  'address', 'article', 'aside', 'blockquote', 'br', 'caption', 'center', 'dd', 'details', 'dialog', 'dir', 'div', 'dl', 'dt',
  'fieldset', 'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hgroup', 'hr', 'legend', 'li',
  'listing', 'main', 'menu', 'nav', 'ol', 'optgroup', 'option', 'p', 'plaintext', 'pre', 'search', 'section', 'summary', 'table',
  'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'ul', 'xmp',
]);
/** What `textOf` writes where such an element starts and ends: a character that the parser lets into no text. */
const DIVIDER = '\0';
/** On the stack of `textOf`, the place where such an element ends. @type {DomNode} */
const DIVISION_END = { nodeName: '#division' };
/**
 * A character of the writing systems that put no space between words, by the scripts it is used with instead of the one
 * it belongs to: two of them share the sound mark ー, which ends many Japanese words, so it belongs to neither.
 */
const UNSPACED_USE = UNSPACED.source.replaceAll('Script=', 'Script_Extensions=');
/** A divider between two of them, where it is no sign that a word ends (東京の<br>歯医者). The divider comes first, so that other text is passed over quickly. */
const WITHIN_UNSPACED = new RegExp(`${DIVIDER}(?<=${UNSPACED_USE}${DIVIDER})(?=${UNSPACED_USE})`, 'gu');

/** The style of each element that has one and was asked for it. @type {WeakMap<DomNode, Map<string, string>>} */
const styles = new WeakMap();
/** @type {Map<string, string>} */
const NO_STYLE = new Map();

/**
 * The declarations of an element's own `style`, parsed once: an element is asked again for each heading, label or
 * element that gives a name around it, and a page may nest thousands of them.
 * @param {DomNode} node
 */
export function styleOf(node) {
  const written = attr(node, 'style');
  if (written === null) return NO_STYLE;
  let style = styles.get(node);
  if (style === undefined) {
    style = parseStyle(written);
    styles.set(node, style);
  }
  return style;
}

/**
 * True when a browser shows what stands before, in and after the element apart. One that its own style lays out in the
 * line (`display: inline-block`, as scripts write around each letter of an animated heading) or gives no box
 * (`display: contents`) divides nothing.
 * @param {DomNode} node
 */
const dividesWords = (node) => DIVIDES_WORDS.has(node.tagName ?? '') && !/^(?:inline|contents)/.test(styleOf(node).get('display') ?? '');

/** What `linesOf` leaves out, fields with their choices and buttons that open a hint: a label that goes on after one says something more. */
const FIELDS = new Set(['input', 'select', 'textarea', 'datalist', 'button']);
/** True when an element stands on lines of its own for `linesOf`: a side comment (HTML's `small`), or one that divides words. @param {DomNode} node */
const dividesLines = (node) => node.tagName === 'small' || dividesWords(node);
/** The start of a text that begins a line in an element of its own: "Phone" and `<span>Type digits only</span>`. */
const CAPITAL_FIRST = /^\s*\p{Lu}/u;

/**
 * @param {DomNode} node
 * @param {string} tag Lower-case tag name.
 * @returns {boolean} True for an element with this tag in the HTML namespace.
 */
export function isHtmlElement(node, tag) {
  return node.tagName === tag && node.namespaceURI === HTML_NS;
}

/**
 * @param {DomNode} node
 * @param {string} name
 * @returns {string|null} Attribute value, or null when the attribute is absent.
 */
export function attr(node, name) {
  if (!node.attrs) return null;
  for (const attribute of node.attrs) {
    if (attribute.name === name) return attribute.value;
  }
  return null;
}

/**
 * @param {DomNode} node
 * @returns {boolean} True when the element says `aria-hidden="true"` (any letter case).
 */
export function isAriaHidden(node) {
  return attr(node, 'aria-hidden')?.trim().toLowerCase() === 'true';
}

/**
 * @param {DomNode} node
 * @returns {number|null} 1-based line where the node starts in the decoded source.
 */
export function lineOf(node) {
  return node.sourceCodeLocation?.startLine ?? null;
}

/**
 * @param {string|null} value
 * @returns {string[]} Lower-cased, whitespace-separated tokens.
 */
export function tokens(value) {
  if (value === null) return [];
  return value.toLowerCase().split(/\s+/).filter((token) => token !== '');
}

/**
 * Text content of a subtree, without script, style, template and noscript
 * text. With `withAlt`, the `alt` of each contained `<img>` counts as text.
 * With `withLabels`, a non-empty `aria-label` on a contained element (an
 * `<svg role="img">` logo, an icon, an image) stands in for that element's
 * content, unless the element says `aria-hidden="true"`. The root's own
 * `aria-label` is never read.
 * Where a line break or a block divides words (`dividesWords`), a space stands between them, except between two
 * characters of writing systems without spaces (`WITHIN_UNSPACED`).
 * Returned raw: callers collapse whitespace and clip.
 *
 * The walk stops once about `2 * clipLength` characters of collapsed text are
 * collected, or after visiting `8 * clipLength` nodes, and reads at most
 * `2 * clipLength` characters of any one text node, `alt` or label. A style, which may be long, is
 * parsed once for all calls (`styleOf`). So the cost of one call is
 * bounded whatever the subtree size, and nested headings stay linear.
 * The returned text is complete up to at least `clipLength` collapsed
 * characters unless a single text node holds more than that much whitespace.
 * @param {DomNode} root
 * @param {boolean} withAlt
 * @param {number} clipLength The length the caller clips the result to.
 * @param {boolean} [withLabels]
 * @returns {string}
 */
export const textOf = (root, withAlt, clipLength, withLabels = false) => dividedText(root, withAlt, clipLength, withLabels).replaceAll(DIVIDER, ' ');

/**
 * The lines of the text that `textOf` reads with `alt` and labels, without the fields and buttons inside and what is
 * hidden: a new one starts at a field, before and after a block, a line break or a side comment, and where a text with a
 * capital at its start belongs to another element than the words before it. Raw, some of them empty; as bounded as
 * `textOf`.
 * @param {DomNode} root
 * @param {number} clipLength
 * @param {(node: DomNode) => boolean} hidden  Whether an element inside is left out as if it were not there.
 */
export const linesOf = (root, clipLength, hidden) => dividedText(root, true, clipLength, true, hidden).split(DIVIDER);

/**
 * What an element says in place of its content: its `aria-label`, when labels are wanted and it does not say
 * `aria-hidden="true"`, else the `alt` of an image. Nothing (a falsy value) when its content counts.
 * @param {DomNode} node @param {boolean} withAlt @param {boolean} withLabels
 */
function saidInstead(node, withAlt, withLabels) {
  const label = withLabels && attr(node, 'aria-hidden') !== 'true' && attr(node, 'aria-label')?.trim();
  return label || (withAlt && isHtmlElement(node, 'img') && attr(node, 'alt'));
}

/**
 * The text of `textOf` or, with `hidden`, of `linesOf`, with a `DIVIDER` in each place that divides words or lines.
 * @param {DomNode} root @param {boolean} withAlt @param {number} clipLength @param {boolean} withLabels
 * @param {(node: DomNode) => boolean} [hidden]
 */
function dividedText(root, withAlt, clipLength, withLabels, hidden) {
  const divides = hidden === undefined ? dividesWords : dividesLines;
  const wanted = 2 * clipLength;
  let nodeBudget = 8 * clipLength;
  let collected = 0;
  /** @type {string[]} */
  const parts = [];
  // One divider for a run of them.
  const divide = () => {
    if (parts.at(-1) !== DIVIDER) parts.push(DIVIDER);
  };
  /** The element that gave the last words, for `linesOf`. @type {DomNode|null|undefined} */
  let speaker;
  /** @param {string} value @param {DomNode|null|undefined} owner  The element that gives it. */
  const add = (value, owner) => {
    const piece = value.length > wanted ? value.slice(0, wanted) : value;
    if (hidden !== undefined && /\p{L}/u.test(piece)) {
      if (owner !== speaker && CAPITAL_FIRST.test(piece)) divide();
      speaker = owner;
    }
    parts.push(piece);
    collected += piece.replace(/\s+/g, ' ').length;
  };
  /** @type {DomNode[]} */
  const stack = [...(root.childNodes ?? [])].reverse();
  while (stack.length > 0 && collected < wanted && nodeBudget > 0) {
    const node = /** @type {DomNode} */ (stack.pop());
    if (node === DIVISION_END) {
      divide();
      continue;
    }
    nodeBudget -= 1;
    if (node.nodeName === '#text') {
      add(node.value ?? '', node.parentNode);
      continue;
    }
    if (!node.tagName || NON_TEXT_ELEMENTS.has(node.tagName) || hidden?.(node)) continue;
    if (hidden !== undefined && FIELDS.has(node.tagName)) {
      divide();
      continue;
    }
    const said = saidInstead(node, withAlt, withLabels);
    if (said) {
      add(` ${said.slice(0, wanted)} `, node);
      continue;
    }
    if (divides(node)) {
      divide();
      stack.push(DIVISION_END);
    }
    const children = node.childNodes ?? [];
    for (let i = children.length - 1; i >= 0; i -= 1) stack.push(children[i]);
  }
  return parts.join('').replace(WITHIN_UNSPACED, '');
}

/**
 * Base URL for resolving relative references: the first `<base href>` in tree
 * order when it resolves to an http(s) URL, otherwise the response URL. Each
 * link of the page parses it again, so one longer than `MAX_URL_LENGTH` loses
 * its query and fragment, which no relative path needs, and is left out when it
 * is still longer: hardly any such link would be usable. One with an `xn--` host longer
 * than any name in the DNS is left out for that cost alone, though `parseUrl`
 * takes such hosts.
 * @param {DomNode} document
 * @param {string} responseUrl
 * @returns {string}
 */
export function findBaseUrl(document, responseUrl) {
  /** @type {DomNode[]} */
  const stack = [document];
  while (stack.length > 0) {
    const node = /** @type {DomNode} */ (stack.pop());
    if (isHtmlElement(node, 'base')) {
      const href = attr(node, 'href');
      if (href !== null) {
        const url = parseUrl(href.trim(), responseUrl);
        if (url === null || (url.protocol !== 'http:' && url.protocol !== 'https:')) return responseUrl;
        const base = url.href.length > MAX_URL_LENGTH ? `${url.origin}${url.pathname}` : url.href;
        return base.length > MAX_URL_LENGTH || (url.hostname.length > MAX_HOST_LETTERS && url.hostname.includes('xn--')) ? responseUrl : base;
      }
    }
    const children = node.childNodes ?? [];
    for (let i = children.length - 1; i >= 0; i -= 1) stack.push(children[i]);
  }
  return responseUrl;
}

/**
 * Absolute `http:` URL for a subresource reference, or null when the reference
 * resolves to anything else.
 * @param {string|null} raw
 * @param {string} baseUrl
 * @returns {string|null}
 */
export function insecureUrl(raw, baseUrl) {
  if (raw === null || raw.trim() === '') return null;
  const url = parseUrl(raw.trim(), baseUrl);
  return url?.protocol === 'http:' ? clip(url.href, LIMITS.maxStringLength) : null;
}

/**
 * At most this many tags of a document are parsed; the rest is left out, like
 * the part of a body beyond `LIMITS.maxBodyBytes`. parse5 builds the whole tree
 * before any list cap applies, and nested formatting tags cost it more than a
 * kilobyte each, so this bounds the memory one page can take (about 300 MB at
 * worst, far less for ordinary markup). Ordinary pages have a few thousand.
 */
export const MAX_PARSED_TAGS = 200_000;

/**
 * The start of `html` up to its `MAX_PARSED_TAGS`-th "<", or all of it.
 * @param {string} html
 * @returns {string}
 */
export function parsedPart(html) {
  let at = -1;
  for (let count = 0; count < MAX_PARSED_TAGS; count += 1) {
    at = html.indexOf('<', at + 1);
    if (at === -1) return html;
  }
  return html.slice(0, at);
}

/**
 * Characters the link, image and hreflang lists of one page may hold in all.
 * Each entry keeps a URL of up to 2048 characters and clipped texts, so the
 * count caps alone would let one page record grow to many megabytes.
 */
export const MAX_LIST_CHARS = 1_000_000;

/**
 * The characters of the strings an entry holds, those in its lists included.
 * @param {object} entry
 * @returns {number}
 */
export function textChars(entry) {
  let total = 0;
  for (const value of Object.values(entry)) {
    if (typeof value === 'string') total += value.length;
    else if (Array.isArray(value)) for (const item of value) if (typeof item === 'string') total += item.length;
  }
  return total;
}
