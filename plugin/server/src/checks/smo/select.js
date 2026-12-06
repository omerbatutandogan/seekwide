// Which sharing images the audit checks, and which pages give each one
// (CHECKS-SPEC "Which sharing images are checked"). Pure.

/** @import { CheckContext, CrawlResult, PageRecord } from '../../types.js' */

import { LIMITS } from '../../config.js';
import { toLocalUrl } from '../../crawl/deployed.js';
import { offLimitsHost, offLimitsReason } from '../../util/off-limits.js';
import { crawlIdentity } from '../../util/site-identity.js';
import { originOf } from '../../util/url.js';
import { compareText, declaredSize, sharingImage } from './helpers.js';

/**
 * @param {CrawlResult} crawl
 * @returns {PageRecord[]} The html pages, in crawl order.
 */
const htmlPagesOf = (crawl) => crawl.pages.filter((page) => page.status === 200 && page.is_html);

/**
 * Why a sharing image was not chosen for the check, besides being on Google Play
 * or a social platform, which `notRequested` (and the run's `not_requested`) counts.
 * - `site_refused`: on a host under the site's name, after the site refused some page requests of the crawl.
 * - `deployed_unmapped`: a local crawl's image on the deployed host name, but in another scheme or on another port than
 *   the deployed address the crawl was told, so it is not read as an address of the local server.
 * - `not_local`: a local crawl's image on any other address than the local server's.
 * - `limit`: an image after the first `max` chosen ones.
 * @typedef {'site_refused'|'deployed_unmapped'|'not_local'|'limit'} NotChosenReason
 */

/**
 * What makes two sharing image URLs one image: for a local crawl told its
 * deployed address, a URL on exactly that origin and the same path on the local
 * server are one file, so both give the local URL; any other URL is its own key.
 * @param {CrawlResult} crawl
 * @returns {(url: string) => string}
 */
export function sharingImageKey(crawl) {
  const local = crawl.options.local === true ? crawl.site_origin : null;
  const deployed = local !== null && crawl.options.deployed_origin ? crawl.options.deployed_origin : null;
  return deployed === null || local === null ? (url) => url : (url) => toLocalUrl(url, deployed, local);
}

/**
 * The sharing image URLs to check, without randomness: each html page's
 * `og:image` (else `twitter:image`), resolved against the page, in crawl
 * order, each image once (`sharingImageKey`: the deployed and the local
 * address of one file are one image, chosen under the address first met), the
 * first `max`. An image on Google Play or a social
 * platform's host is never chosen and is counted in `notRequested`; with
 * `skipSite`, no image on a host under the site's name (`sharesName`) is
 * chosen. For a site on this machine only images on its own origin are
 * chosen, so every chosen image is one the check may request. When that crawl
 * was told the deployed address (`options.deployed_origin`), an image on
 * exactly that origin is chosen as well and requested at the same path on the
 * local server (`localAt`), as the crawl reads canonicals and links there;
 * `urls` keep the address the page wrote.
 * @param {CrawlResult} crawl
 * @param {number} [max]
 * @param {boolean} [skipSite]
 * @returns {{urls: string[], images: number, notRequested: string[], localAt: Map<string, string>, notChosen: Partial<Record<NotChosenReason, number>>}}
 *   `images`: distinct http(s) sharing images, by `sharingImageKey`; `notRequested`: the distinct ones on hosts the plugin never contacts;
 *   `localAt`: for each chosen URL on the deployed origin, the local URL it is requested at; `notChosen`: how many
 *   other distinct URLs were left out, per reason, with only the reasons that occurred.
 */
export function selectSocialImages(crawl, max = LIMITS.maxSocialImageChecks, skipSite = false) {
  const skip = skipSite ? crawlIdentity(crawl).sharesName : null;
  // A crawl of a site on this machine checks only the images on that site's own address, as the media module does.
  const onlyOrigin = crawl.options.local === true ? crawl.site_origin : null;
  // ... and reads an image at the deployed address as the same path on the local server, as the crawl reads canonicals.
  const deployed = onlyOrigin !== null && crawl.options.deployed_origin ? crawl.options.deployed_origin : null;
  const isDeployed = deployed === null ? null : crawlIdentity(crawl).isDeployed;
  const keyOf = sharingImageKey(crawl);
  /** Keys of the distinct images. @type {Set<string>} */
  const all = new Set();
  /** @type {Set<string>} */
  const notRequested = new Set();
  /** @type {string[]} */
  const urls = [];
  /** @type {Map<string, string>} */
  const localAt = new Map();
  /** @type {Partial<Record<NotChosenReason, number>>} */
  const notChosen = {};
  /** @param {NotChosenReason} reason */
  const leaveOut = (reason) => { notChosen[reason] = (notChosen[reason] ?? 0) + 1; };
  for (const page of htmlPagesOf(crawl)) {
    const url = sharingImage(page)?.url ?? null;
    if (url === null || !/^https?:/.test(url)) continue;
    const at = keyOf(url);
    if (all.has(at)) continue;
    all.add(at);
    if (offLimitsReason(url) !== null) {
      notRequested.add(url);
      continue;
    }
    if (skip !== null && skip(new URL(url).host)) {
      leaveOut('site_refused');
      continue;
    }
    if (onlyOrigin !== null && originOf(at) !== onlyOrigin) {
      leaveOut(isDeployed !== null && isDeployed(url) ? 'deployed_unmapped' : 'not_local');
      continue;
    }
    if (urls.length >= max) {
      leaveOut('limit');
      continue;
    }
    urls.push(url);
    if (at !== url) localAt.set(url, at);
  }
  return { urls, images: all.size, notRequested: [...notRequested], localAt, notChosen };
}

/**
 * The platform domains of off-limits URLs, as reports name them (`facebook.com`
 * for https://a_b.facebook.com/x), each once, sorted.
 * @param {string[]} urls
 * @returns {string[]}
 */
export const notRequestedHosts = (urls) => [...new Set(urls.map(offLimitsHost).filter(Boolean))].sort(compareText);

/**
 * Where a sharing image is given.
 * @typedef {Object} SharingUse
 * @property {string} url             The first html page, by sorted URL, that gives it.
 * @property {'og:image'|'twitter:image'} property  The property that page gives it with.
 * @property {string} value           The value as that page wrote it.
 * @property {string} image           That value resolved against the page: the image's URL as that page names it.
 * @property {{width: number, height: number}|null} declared  `og:image:width` and `og:image:height` of that page.
 * @property {string[]} others        The other pages, sorted.
 */

/**
 * For each sharing image of an html page, where it is given, by its
 * `sharingImageKey`: the pages that name one file at the deployed and at the
 * local address are the pages of one image.
 * @param {CheckContext} ctx
 * @returns {Map<string, SharingUse>}
 */
export function sharingUses(ctx) {
  const keyOf = sharingImageKey(ctx.crawl);
  /** @type {Map<string, PageRecord[]>} */
  const byImage = new Map();
  for (const page of ctx.htmlPages) {
    const url = sharingImage(page)?.url ?? null;
    if (url === null) continue;
    const key = keyOf(url);
    byImage.set(key, [...(byImage.get(key) ?? []), page]);
  }
  /** @type {Map<string, SharingUse>} */
  const result = new Map();
  for (const [url, pages] of byImage) {
    const [first, ...others] = [...pages].sort((a, b) => compareText(a.url, b.url));
    const image = /** @type {NonNullable<ReturnType<typeof sharingImage>>} */ (sharingImage(first));
    result.set(url, {
      url: first.url, property: image.property, value: image.value, image: /** @type {string} */ (image.url),
      declared: image.property === 'og:image' ? declaredSize(first) : null,
      others: others.map((page) => page.url).slice(0, LIMITS.maxRelatedUrls),
    });
  }
  return result;
}
