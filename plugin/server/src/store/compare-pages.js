// The pages of two crawls, compared by address, for a redesign or a move to a
// new address: which pages of the older crawl the newer one found as pages,
// found redirected, found failing, or did not reach. Addresses are compared
// by path and query, so a move to another domain compares the same paths.
// Pure: no request is sent; it reads only the two stored crawls.

/** @import { CrawlResult, PageRecord } from '../types.js' */

/**
 * @typedef {Object} PageComparison
 * @property {number} base_pages     Pages of the older crawl: HTML that answered 200 without a redirect.
 * @property {number} current_pages  The same, in the newer crawl.
 * @property {number} kept           Pages of the older crawl that are pages at the same path in the newer one.
 * @property {{path: string, to: string}[]} redirected  Answered with a redirect that ends in a page (200).
 * @property {{path: string, status: number}[]} failing  Answered with an error, or a redirect that ends in one (0: the request failed).
 * @property {string[]} not_reached  Not requested by the newer crawl: no link, sitemap or redirect it followed led there.
 * @property {string[]} added        Pages of the newer crawl at a path the older one did not have as a page.
 * @property {string[]} notes
 */

/**
 * Path and query of an address, or the address itself when it does not parse.
 * @param {string} url
 */
export function pathOf(url) {
  try {
    const parsed = new URL(url);
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return url;
  }
}

/** @param {PageRecord} page */
const isPage = (page) => page.is_html && page.status === 200 && page.redirect_chain.length === 0;

/** @param {string} a @param {string} b */
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * @param {CrawlResult} base     The crawl of the older run.
 * @param {CrawlResult} current  The crawl of the newer run.
 * @param {{base: string, current: string}} runIds
 * @returns {PageComparison}
 */
export function comparePages(base, current, runIds) {
  const basePaths = [...new Set(base.pages.filter(isPage).map((page) => pathOf(page.url)))].sort(byText);
  const currentPages = new Set(current.pages.filter(isPage).map((page) => pathOf(page.url)));
  /** @type {Map<string, PageRecord>} */
  const requested = new Map();
  for (const page of current.pages) if (!requested.has(pathOf(page.url))) requested.set(pathOf(page.url), page);

  let kept = 0;
  /** @type {PageComparison['redirected']} */
  const redirected = [];
  /** @type {PageComparison['failing']} */
  const failing = [];
  /** @type {string[]} */
  const notReached = [];
  for (const path of basePaths) {
    if (currentPages.has(path)) {
      kept += 1;
      continue;
    }
    const page = requested.get(path);
    if (page === undefined) notReached.push(path);
    else if (page.redirect_chain.length > 0 && (page.final_status === 200 || page.final_external)) redirected.push({ path, to: page.final_url });
    else if (page.status === 200) kept += 1;
    else failing.push({ path, status: page.redirect_chain.length > 0 ? page.final_status : page.status });
  }
  const baseSet = new Set(basePaths);
  const added = [...currentPages].filter((path) => !baseSet.has(path)).sort(byText);

  /** @type {string[]} */
  const notes = [];
  if (base.site_origin !== current.site_origin) {
    notes.push(`The crawls are of ${base.site_origin} and ${current.site_origin}; pages are compared by path. Whether the old addresses on ${base.site_origin} redirect is not tested: no request goes to them.`);
  }
  if (current.truncated) notes.push(`The crawl of run ${runIds.current} stopped at its limit, so some pages it did not reach may exist.`);
  if (base.truncated) notes.push(`The crawl of run ${runIds.base} stopped at its limit, so it may not list every page the site had.`);
  if (notReached.length > 0) {
    notes.push('A page not reached was not requested by the newer crawl: nothing it followed led there. It may redirect or fail; check those addresses, or link to them, before calling them lost.');
  }
  return { base_pages: basePaths.length, current_pages: currentPages.size, kept, redirected, failing, not_reached: notReached, added, notes };
}
