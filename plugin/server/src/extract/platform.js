// Signs of the system a site is built with, read from the markup of a page: the generator meta tag and the
// addresses the system serves its own scripts, styles and images from. Pure. A hint for the skills, which ask the user
// to confirm it: no check reads it, so it never changes a finding or a score.

/** @import { DomNode } from './dom.js' */

import { parseUrl } from '../util/url.js';
import { attr } from './dom.js';

/**
 * Every sign, in the order they are reported. Each names the platform (a value of the profile's `platform`) before
 * the dot. Hosts and paths are where these systems serve their own files; the generator values are the names they
 * write into `<meta name="generator">`.
 */
export const PLATFORM_SIGNS = Object.freeze([
  'wordpress.generator', 'wordpress.paths',
  'shopify.assets',
  'wix.generator', 'wix.assets',
  'squarespace.assets',
  'webflow.generator', 'webflow.site_attribute', 'webflow.assets',
  'nextjs.assets',
]);

/** Generator values, by their first word. */
/** @type {[RegExp, string][]} */
const GENERATORS = [[/^wordpress\b/i, 'wordpress.generator'], [/^wix\.com\b/i, 'wix.generator'], [/^webflow\b/i, 'webflow.generator']];
/** Asset hosts, matched exactly or as a parent domain. */
const HOSTS = new Map([
  ['cdn.shopify.com', 'shopify.assets'],
  ['static.parastorage.com', 'wix.assets'], ['static.wixstatic.com', 'wix.assets'],
  ['static1.squarespace.com', 'squarespace.assets'], ['assets.squarespace.com', 'squarespace.assets'], ['images.squarespace-cdn.com', 'squarespace.assets'],
  ['assets.website-files.com', 'webflow.assets'], ['cdn.prod.website-files.com', 'webflow.assets'], ['uploads-ssl.webflow.com', 'webflow.assets'],
]);
/** Paths, on any host: a WordPress site can serve its uploads from a CDN, and a Shopify store its files from its own domain. */
/** @type {[RegExp, string][]} */
const PATHS = [[/^\/wp-(?:content|includes)\//, 'wordpress.paths'], [/^\/cdn\/shop\//, 'shopify.assets'], [/^\/_next\/static\//, 'nextjs.assets']];
/** The attribute that names a file, by element. */
const URL_ATTRIBUTE = new Map([['script', 'src'], ['link', 'href'], ['img', 'src']]);

/**
 * @param {string} host
 * @returns {string|null}
 */
function hostSign(host) {
  for (const [domain, sign] of HOSTS) {
    if (host === domain || host.endsWith(`.${domain}`)) return sign;
  }
  return null;
}

/**
 * Read one HTML element for platform signs.
 * @param {DomNode} node
 * @param {string} baseUrl
 * @param {Set<string>} found  The signs found on the page so far.
 */
export function visitPlatform(node, baseUrl, found) {
  const tag = /** @type {string} */ (node.tagName);
  if (tag === 'meta') {
    if (attr(node, 'name')?.trim().toLowerCase() !== 'generator') return;
    const content = (attr(node, 'content') ?? '').trim();
    for (const [pattern, sign] of GENERATORS) if (pattern.test(content)) found.add(sign);
    return;
  }
  if (tag === 'html') {
    if (attr(node, 'data-wf-site') !== null) found.add('webflow.site_attribute');
    return;
  }
  const name = URL_ATTRIBUTE.get(tag);
  const raw = name === undefined ? null : attr(node, name);
  if (raw === null || raw.trim() === '') return;
  const url = parseUrl(raw.trim(), baseUrl);
  if (url === null || (url.protocol !== 'https:' && url.protocol !== 'http:')) return;
  const sign = hostSign(url.hostname.toLowerCase());
  if (sign !== null) found.add(sign);
  for (const [pattern, pathSign] of PATHS) if (pattern.test(url.pathname)) found.add(pathSign);
}

/**
 * The signs found, in `PLATFORM_SIGNS` order.
 * @param {Set<string>} found
 * @returns {string[]}
 */
export function platformSignsOf(found) {
  return PLATFORM_SIGNS.filter((sign) => found.has(sign));
}

/**
 * What the crawled html pages say about the system the site is built with, most pages first. A hint to confirm with
 * the user, never a fact: a sign can be copied, and a page can carry the files of another system.
 * @param {{platform_signs?: string[]}[]} pages  The html pages of the crawl.
 * @returns {{pages_read: number, platforms: {platform: string, pages: number, signs: string[]}[]}}
 */
export function platformSummary(pages) {
  /** @type {Map<string, {pages: number, signs: Set<string>}>} */
  const byPlatform = new Map();
  for (const page of pages) {
    const signs = (page.platform_signs ?? []).filter((sign) => PLATFORM_SIGNS.includes(sign));
    for (const platform of new Set(signs.map((sign) => sign.split('.', 1)[0]))) {
      const entry = byPlatform.get(platform) ?? { pages: 0, signs: new Set() };
      entry.pages += 1;
      for (const sign of signs) if (sign.startsWith(`${platform}.`)) entry.signs.add(sign);
      byPlatform.set(platform, entry);
    }
  }
  const order = (/** @type {string} */ platform) => PLATFORM_SIGNS.findIndex((sign) => sign.startsWith(`${platform}.`));
  const platforms = [...byPlatform]
    .map(([platform, { pages: count, signs }]) => ({ platform, pages: count, signs: PLATFORM_SIGNS.filter((sign) => signs.has(sign)) }))
    .sort((a, b) => b.pages - a.pages || order(a.platform) - order(b.platform));
  return { pages_read: pages.length, platforms };
}
