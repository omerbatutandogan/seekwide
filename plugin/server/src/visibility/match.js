// Whether an answer mentions the brand and whether a cited URL is on the
// site. Pure, apart from the Public Suffix List that public-suffix.js reads once.

import { registrableDomain } from '../util/public-suffix.js';
import { hostName } from '../util/site-identity.js';
import { collapseWhitespace } from '../util/strings.js';

/** Changes whenever matching changes what it reports; stored with every run so old runs can be re-scored. */
export const MATCHER_VERSION = '1';

/** Characters kept around a mention, the mention included, so a person can check it. */
const WINDOW = 60;
/** A Markdown link, with the parentheses OpenAI puts around an inline citation; its URL may hold one level of parentheses. */
const MARKDOWN_LINK = /\(?\[([^\]\n]{0,500})\]\((?:[^()\s]|\([^()\s]{0,200}\)){0,2100}\)\)?/g;
/** Link text that is only a host name, as in OpenAI's citation links ("acme.com"). */
const HOST_TEXT = /^\s*(?:www\.)?[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+\s*$/u;
/** A bare http(s) URL. */
const BARE_URL = /https?:\/\/[^\s()<>]+/gi;

/**
 * The prose of an answer: its text without link targets and bare URLs, and
 * without the text of a link that is only a host name. The Responses API
 * writes each citation into the text as a link such as
 * "([acme.com](https://acme.com/…))", so a cited site would otherwise read as
 * a mention of a brand named like its domain; a link whose text names
 * something ("[Acme CRM](…)") keeps that text.
 * @param {string} text
 * @returns {string}
 */
export function answerProse(text) {
  return text.replace(MARKDOWN_LINK, (_, label) => (HOST_TEXT.test(label) ? ' ' : ` ${label} `)).replace(BARE_URL, ' ');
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
    return { matched: true, window: collapseWhitespace(subject.slice(start, end)) };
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
