// Whether an answer mentions the brand and whether a cited URL is on the
// site. Pure, apart from the Public Suffix List that public-suffix.js reads once.

import { registrableDomain } from '../util/public-suffix.js';
import { hostName } from '../util/site-identity.js';
import { collapseWhitespace } from '../util/strings.js';
import { isHttpUrl } from './record.js';

/** Changes whenever matching changes what it reports; stored with every run so old runs can be re-scored. */
export const MATCHER_VERSION = '1';

/** Characters kept around a mention, the mention included, so a person can check it. */
const WINDOW = 60;
/** The longest window kept, for a brand name longer than `WINDOW`. */
const WINDOW_MAX = 200;
/** A Markdown link, with the parentheses OpenAI puts around an inline citation; its URL may hold one level of parentheses. */
const MARKDOWN_LINK = /(\()?\[([^\]\n]{0,500})\]\((?:[^()\s]|\([^()\s]{0,200}\)){0,2100}\)(\))?/g;
/** A bare http(s) URL. */
const BARE_URL = /https?:\/\/[^\s()<>]+/gi;

/**
 * The prose of an answer: its text without link targets and bare URLs, and
 * without citations. The Responses API writes each citation into the text as
 * a link wrapped in parentheses, "([acme.com](https://acme.com/…))" or with a
 * page title as its text, so a cited site would otherwise read as a mention
 * of the brand; such a link is removed whole. Any other link keeps its text,
 * so "[Acme CRM](…)" or "[Booking.com](…)" written in the prose still names
 * the brand.
 * @param {string} text
 * @returns {string}
 */
export function answerProse(text) {
  return text.replace(MARKDOWN_LINK, (_, open, label, close) => (open !== undefined && close !== undefined ? ' ' : `${open ?? ''} ${label} ${close ?? ''}`)).replace(BARE_URL, ' ');
}

/**
 * Text as names are compared: Unicode NFKC, diacritics removed, lower case.
 * Removing a combining mark never changes where a word starts, so positions
 * are found in this form and the window is cut from it.
 * @param {string} value
 * @returns {string}
 */
export function foldText(value) {
  return value.normalize('NFKC').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().normalize('NFC');
}

/**
 * A function that says whether a text names one of `names` as a whole word
 * (no letter or digit right before or after), outside links and URLs
 * (`answerProse`), and gives the 60 characters of the folded text around the
 * first match. Names are folded like the text; blank names are ignored.
 * @param {string[]} names  `brand.name` and `brand.alternate_names`.
 * @returns {(text: string) => {matched: boolean, window: string|null}}
 */
export function brandMatcher(names) {
  const folded = [...new Set(names.map((name) => collapseWhitespace(foldText(name))).filter((name) => name !== ''))]
    .sort((a, b) => b.length - a.length);
  const escape = (/** @type {string} */ s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
  const pattern = folded.length === 0 ? null : new RegExp(`(?<![\\p{L}\\p{N}])(?:${folded.map(escape).join('|')})(?![\\p{L}\\p{N}])`, 'u');
  return (text) => {
    if (pattern === null) return { matched: false, window: null };
    const subject = foldText(answerProse(text));
    const match = pattern.exec(subject);
    if (match === null) return { matched: false, window: null };
    const side = Math.max(0, Math.floor((WINDOW - match[0].length) / 2));
    const start = Math.max(0, match.index - side);
    const end = Math.min(subject.length, match.index + match[0].length + side);
    // Control characters removed and the length bounded, as the run record requires of a window.
    return { matched: true, window: collapseWhitespace(subject.slice(start, end).replace(/[\u0000-\u001f\u007f]/g, ' ')).slice(0, WINDOW_MAX) };
  };
}

/**
 * A function that says whether a URL is on the site of `siteUrl`: an http(s)
 * URL whose host has the site's registrable domain, so subdomains count; for a
 * host without one (an IP address, a single label) only that host.
 * Throws TypeError when `siteUrl` is not an http(s) URL.
 * @param {string} siteUrl  `profile.site_url`.
 * @returns {(url: string) => boolean}
 */
export function siteMatcher(siteUrl) {
  const site = httpHost(siteUrl);
  if (site === null) throw new TypeError('siteMatcher needs an http(s) site URL.');
  const domain = registrableDomain(site);
  return (url) => {
    const host = httpHost(url);
    if (host === null) return false;
    return domain === null ? host === site : registrableDomain(host) === domain;
  };
}

/**
 * @param {string} url
 * @returns {string|null}  The host name without "www.", a port or a trailing dot; null unless an http(s) URL.
 */
function httpHost(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  return hostName(parsed.hostname);
}

/**
 * A cited URL as it is stored and counted: parsed and written out again (so
 * control characters are percent-encoded), without its fragment and its
 * `utm_*` parameters (OpenAI adds `utm_source=openai`), so one page cited in
 * two forms counts once. Null unless an http(s) URL of at most 2,048
 * characters that the run record accepts.
 * @param {unknown} value
 * @returns {string|null}
 */
export function citationUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  url.hash = '';
  // The query is filtered as written, never re-serialized, so the rest of it stays as cited.
  const kept = url.search.slice(1).split('&').filter((part) => part !== '' && !/^utm_[^=]*(=|$)/i.test(part));
  url.search = kept.length === 0 ? '' : `?${kept.join('&')}`;
  return isHttpUrl(url.href) ? url.href : null;
}
