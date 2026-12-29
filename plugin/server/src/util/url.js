// URL helpers shared by the crawler, the extractor and the checks.
// Everything here is pure and deterministic.

import { trimEnd } from './strings.js';

const TRACKING_PARAMS = new Set([
  'gclid', 'gbraid', 'wbraid', 'dclid', 'fbclid', 'msclkid', 'yclid',
  'mc_cid', 'mc_eid', 'igshid', '_hsenc', '_hsmi',
]);
const TRACKING_PREFIXES = ['utm_'];

// File extensions that are never HTML pages. Links to these are recorded but not crawled.
const NON_HTML_EXTENSIONS = new Set([
  'jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'svg', 'ico', 'bmp', 'tif', 'tiff',
  'css', 'js', 'mjs', 'map', 'json', 'xml', 'rss', 'atom', 'txt', 'csv',
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods',
  'zip', 'gz', 'tar', 'rar', '7z', 'dmg', 'exe', 'apk', 'pkg',
  'mp3', 'mp4', 'm4a', 'm4v', 'mov', 'avi', 'webm', 'ogg', 'wav', 'flac',
  'woff', 'woff2', 'ttf', 'otf', 'eot', 'wasm',
]);

/**
 * @param {string} name Decoded query parameter name.
 * @returns {boolean}
 */
function isTrackingParam(name) {
  const lower = name.toLowerCase();
  if (TRACKING_PARAMS.has(lower)) return true;
  return TRACKING_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

/**
 * Remove tracking parameters from a raw query string (without the leading "?").
 * The remaining pairs keep their original order and encoding.
 * @param {string} query
 * @returns {string}
 */
function stripTrackingParams(query) {
  const kept = [];
  for (const pair of query.split('&')) {
    if (pair === '') continue;
    const rawName = pair.split('=', 1)[0];
    let name = rawName;
    try {
      name = decodeURIComponent(rawName.replace(/\+/g, ' '));
    } catch {
      // Malformed escape: compare the raw name instead.
    }
    if (!isTrackingParam(name)) kept.push(pair);
  }
  return kept.join('&');
}

const UNRESERVED = /^[A-Za-z0-9._~-]$/;

/** A `%` that does not start an escape. */
const LONE_PERCENT = /%(?![0-9a-fA-F]{2})/;

/**
 * Percent escapes of unreserved characters (letters, digits, `-`, `.`, `_`,
 * `~`) decoded, and the hex digits of every other escape upper-cased. RFC 3986
 * (6.2.2.1 and 6.2.2.2) makes both forms of such a URL equivalent, and RFC
 * 9309 (2.2.2) compares robots.txt paths this way. In a text with a `%` that
 * starts no escape nothing is decoded, because a decoded digit after it would
 * make a new escape (`%%37E` would become `%7E`); so applying this twice gives
 * what applying it once does.
 * @param {string} text
 * @returns {string}
 */
export function normalizeEscapes(text) {
  if (LONE_PERCENT.test(text)) return text.replace(/%[0-9a-fA-F]{2}/g, (escape) => escape.toUpperCase());
  return text.replace(/%[0-9a-fA-F]{2}/g, (escape) => {
    const char = String.fromCharCode(Number.parseInt(escape.slice(1), 16));
    return UNRESERVED.test(char) ? char : escape.toUpperCase();
  });
}

/** Characters that may be written as typed or percent-encoded in a path, and that browsers leave as they are written. */
const LEFT_AS_TYPED = /%(?:21|27|28|29|2A)/gi;

/**
 * True when two normalized URLs name the same page as far as a canonical link
 * is concerned: equal once the escapes of `!`, `'`, `(`, `)` and `*` are
 * decoded. Browsers send these characters as they are written, so a page
 * linked as `/Today's_article` and a canonical to `/Today%27s_article` are one
 * page; RFC 3986 does not require the two to be equal, so `normalizeUrl` keeps
 * them apart.
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
export function sameCanonicalTarget(a, b) {
  if (a === b) return true;
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const plain = (/** @type {string} */ url) => url.replace(LEFT_AS_TYPED, (escape) => String.fromCharCode(Number.parseInt(escape.slice(1), 16)));
  return plain(a) === plain(b);
}

/**
 * The longest URL the plugin works with, in characters. Longer ones are treated
 * like URLs that are not http(s): never requested, never matched against
 * robots.txt rules, never stored. The sitemaps protocol sets the same limit.
 * Only a redirect followed by the link, image or file checks can lead to a longer
 * one (`rawTarget` in net/polite.js).
 */
export const MAX_URL_LENGTH = 2048;
/** A raw value this long cannot shrink to a usable URL; it is refused before parsing. */
const MAX_RAW_URL_LENGTH = 8 * MAX_URL_LENGTH;

/** The longest name the DNS can hold, in characters. */
export const MAX_HOST_LETTERS = 253;
/** The longest host with an `xn--` label that is read, in characters: four for each letter, more than any natural text we tried needs. */
const MAX_ASCII_HOST = 4 * MAX_HOST_LETTERS;
/** What `URL` leaves out before it reads an address: control characters and spaces at the start, tabs and line breaks anywhere. */
const LEFT_OUT = /^[\0- ]+|[\t\n\r]+/g;
/** The same control characters and the space, which `URL` leaves out at the end too. */
const CONTROLS = String.fromCharCode(...Array(33).keys());
/** The schemes whose hosts `URL` converts to ASCII. */
const HOST_SCHEMES = new Set(['http', 'https', 'ws', 'wss', 'ftp', 'file']);

/** @param {string} text  Without what `LEFT_OUT` matches. */
const schemeOf = (text) => /^([a-z][a-z0-9+.-]*):/i.exec(text)?.[1].toLowerCase();

/**
 * The host of an address as it is written, found where the URL Standard (4.4) finds it; '' when the address names none
 * itself, or one that is not converted to ASCII.
 *
 * An address without a scheme has that of the base. After a scheme other than the base's any number of slashes and
 * backslashes may stand before the host, none too; after the base's, written or not, it takes two at least, because
 * fewer begin a path. The host of a `file:` address follows exactly two, and has no user name or port beside it.
 * @param {string} raw
 * @param {string|undefined} base
 * @returns {string}
 */
function writtenHost(raw, base) {
  const text = trimEnd(raw.replace(LEFT_OUT, ''), CONTROLS);
  const own = schemeOf(text);
  const inherited = base === undefined ? undefined : schemeOf(base.replace(LEFT_OUT, ''));
  const scheme = own ?? inherited;
  if (scheme === undefined || !HOST_SCHEMES.has(scheme)) return '';
  const rest = own === undefined ? text : text.slice(own.length + 1);
  const slashes = /** @type {RegExpExecArray} */ (/^[/\\]*/.exec(rest))[0].length;
  if (scheme === 'file' ? slashes !== 2 : slashes < 2 && scheme === inherited) return '';
  const authority = rest.slice(slashes).split(/[/\\?#]/, 1)[0];
  return scheme === 'file' ? authority : authority.slice(authority.lastIndexOf('@') + 1).split(':', 1)[0];
}

/**
 * Whether a host has an `xn--` label and is too long to be one that `parseUrl` gives.
 * @param {string} host  In ASCII.
 */
const tooLongInAscii = (host) => host.length > MAX_ASCII_HOST && /(?:^|\.)xn--/i.test(host);

/**
 * Whether a host is not worth asking `URL` about: it refuses it, or no such name exists, and it would need long to answer.
 * @param {string} host  As `writtenHost` gives it.
 * @returns {boolean}
 * @throws {URIError}  When its escapes cannot be decoded, which `URL` refuses too.
 */
function hopelessHost(host) {
  // Refused, but Node takes everything that follows a `[` without its `]` for the host first.
  if (host.indexOf('[') > 0) return true;
  if (host.length <= MAX_HOST_LETTERS) return false;
  const name = decodeURIComponent(host);
  return /[^\0-\x7f]/.test(name) ? /^.{254}/su.test(name) : tooLongInAscii(name);
}

/** The last question to `parseUrl` and its answer: several readers of a page ask for the same address one after another. */
let last = { raw: '', base: /** @type {string|undefined} */ (undefined), url: /** @type {URL|null} */ (null) };

/**
 * What `new URL(raw, base)` gives, or null where that throws. Text of a website, an imported file or a stored run becomes
 * a URL here and nowhere else, because `URL` needs time that grows with the square of the length of a host name outside
 * ASCII: 0.3 ms for 253 different letters, a second for 16,300, and a page of 5 MB has room for a hundred of those.
 *
 * So two kinds of host get null, though `URL` may take them; no name in the DNS has more than 253 characters:
 * - one with letters outside ASCII and more than 253 letters in all, counted as written, after decoding percent escapes;
 * - one with an `xn--` label and more than 1,012 characters, whether it was written so or `URL` made it from the letters.
 *   The same limit for both means that an address `parseUrl` gave is always read again.
 *
 * A host in plain ASCII keeps its answer at any length, because `URL` reads it in linear time.
 *
 * Whoever asks the same again gets the same object, so it must not be changed.
 * @param {string} raw
 * @param {string} [base]  An address that `URL` gave.
 * @returns {Readonly<URL>|null}
 */
export function parseUrl(raw, base) {
  if (raw !== last.raw || base !== last.base) last = { raw, base, url: readUrl(raw, base) };
  return last.url;
}

/**
 * @param {string} raw
 * @param {string|undefined} base
 * @returns {URL|null}
 */
function readUrl(raw, base) {
  try {
    if (raw.length > MAX_HOST_LETTERS && hopelessHost(writtenHost(raw, base))) return null;
    const url = new URL(raw, base);
    return tooLongInAscii(url.hostname) && HOST_SCHEMES.has(url.protocol.slice(0, -1)) ? null : url;
  } catch {
    return null;
  }
}

/**
 * The last address `normalizeUrl` put in its normal form, without its fragment: under a base with a query of 1,000
 * parameters each link to `#a`, `#b` and so on would read them all again.
 */
let lastNormal = { address: '', normal: /** @type {string|null} */ (null) };

/**
 * Resolve and normalize a URL for crawling and de-duplication.
 *
 * - resolves `raw` against `base` when a base is given
 * - accepts only http and https
 * - lower-cases the scheme and host and drops default ports (done by `URL`)
 * - removes the fragment and any credentials
 * - removes known tracking parameters; other parameters keep order and encoding
 * - upper-cases the hex digits of percent escapes, so `%c3%a7` and `%C3%A7` are one URL,
 *   and decodes the escapes of unreserved characters, so `%7Euser` and `~user` are one URL
 *
 * Trailing slashes and letter case in the path are left alone: those are real
 * differences that the audit needs to see.
 *
 * @param {string} raw
 * @param {string} [base]
 * @returns {string|null} The normalized URL, or null when `raw` is not an http(s)
 *   URL, `parseUrl` refuses its host, or the result is longer than `MAX_URL_LENGTH`.
 */
export function normalizeUrl(raw, base) {
  if (typeof raw !== 'string' || raw.length > MAX_RAW_URL_LENGTH) return null;
  const trimmed = raw.trim();
  if (trimmed === '') return null;

  const url = parseUrl(trimmed, base || undefined);
  if (url === null || (url.protocol !== 'http:' && url.protocol !== 'https:')) return null;

  // Put together from its parts: each setter of a `URL` parses the whole address again.
  const path = `${url.origin}${url.pathname}`;
  const address = `${path}${url.search}`;
  if (address !== lastNormal.address) {
    const query = stripTrackingParams(url.search.slice(1));
    const href = `${path}${query === '' ? '' : `?${query}`}`;
    lastNormal = { address, normal: href.length > MAX_URL_LENGTH ? null : normalizeEscapes(href) };
  }
  return lastNormal.normal;
}

// Whether a host is the audited site is decided in one place, site-identity.js;
// `hostKey` and `isInternalUrl` are re-exported for the modules that read them here.
export { hostKey, isInternalUrl } from './site-identity.js';

/**
 * Rough "page template" of a URL: its first path segment plus the number of
 * segments, for example "/blog#2" for /blog/my-post. The crawler samples across
 * signatures so a small page budget still covers every section of a site.
 * @param {string} url Absolute URL.
 * @returns {string}
 */
export function templateSignature(url) {
  let pathname;
  try {
    pathname = new URL(url).pathname;
  } catch {
    return '/#0';
  }
  const segments = pathname.split('/').filter((segment) => segment !== '');
  return `/${segments[0] ?? ''}#${segments.length}`;
}

/**
 * False for URLs whose path ends in a known non-HTML file extension.
 * @param {string} url Absolute URL.
 * @returns {boolean}
 */
export function looksLikeHtmlUrl(url) {
  let pathname;
  try {
    pathname = new URL(url).pathname;
  } catch {
    return false;
  }
  const lastSegment = pathname.slice(pathname.lastIndexOf('/') + 1);
  const dot = lastSegment.lastIndexOf('.');
  if (dot === -1) return true;
  return !NON_HTML_EXTENSIONS.has(lastSegment.slice(dot + 1).toLowerCase());
}

/**
 * @param {string} url Absolute URL.
 * @returns {string|null} Origin such as "https://example.com", or null for an invalid URL and for a `blob:` one, whose
 *   origin is that of a second address inside it.
 */
export function originOf(url) {
  const parsed = parseUrl(url);
  return parsed === null || parsed.protocol === 'blob:' ? null : parsed.origin;
}
