/** @import { CheckResult, PageRecord } from '../../types.js' */

import { caseLanguage, collapseWhitespace } from '../../util/strings.js';

// Shared pieces of the SEO check definitions: the documentation each rule is
// based on, the fields every definition has in common, and the grouping used by
// the duplicate checks.

/** Date the documentation below was last read and confirmed to support the rules. */
const LAST_VERIFIED = '2026-11-11';

/** Fields that are the same for every SEO check. */
export const SEO = Object.freeze({
  module: /** @type {const} */ ('seo'),
  engine: /** @type {const} */ ('code'),
  last_verified: LAST_VERIFIED,
});

/** Official documentation the rules are based on. */
export const DOCS = Object.freeze({
  ROBOTS_INTRO: 'https://developers.google.com/search/docs/crawling-indexing/robots/intro',
  ROBOTS_SPEC: 'https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec',
  NOINDEX: 'https://developers.google.com/search/docs/crawling-indexing/block-indexing',
  CANONICAL: 'https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls',
  CANONICAL_TROUBLESHOOTING: 'https://developers.google.com/search/docs/crawling-indexing/canonicalization-troubleshooting',
  SITEMAP_OVERVIEW: 'https://developers.google.com/search/docs/crawling-indexing/sitemaps/overview',
  SITEMAP_BUILD: 'https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap',
  TITLE: 'https://developers.google.com/search/docs/appearance/title-link',
  HTML_TITLE: 'https://html.spec.whatwg.org/multipage/semantics.html#the-title-element',
  SNIPPET: 'https://developers.google.com/search/docs/appearance/snippet',
  HTML_META_DESCRIPTION: 'https://html.spec.whatwg.org/multipage/semantics.html#meta-description',
  HTTP_STATUS: 'https://developers.google.com/crawling/docs/troubleshooting/http-status-codes',
  NETWORK_ERRORS: 'https://developers.google.com/crawling/docs/troubleshooting/dns-network-errors',
  REDIRECT_CHAINS: 'https://developers.google.com/search/docs/crawling-indexing/site-move-with-url-changes',
  MOBILE: 'https://web.dev/articles/responsive-web-design-basics',
  HTTPS: 'https://web.dev/articles/why-https-matters',
  HTTPS_REDIRECT: 'https://web.dev/articles/enable-https',
  MIXED_CONTENT: 'https://web.dev/articles/what-is-mixed-content',
  LANG: 'https://www.w3.org/WAI/WCAG22/Understanding/language-of-page.html',
  HEADINGS: 'https://www.w3.org/WAI/tutorials/page-structure/headings/',
  STRUCTURED_DATA: 'https://developers.google.com/search/docs/appearance/structured-data/sd-policies',
  HELPFUL_CONTENT: 'https://developers.google.com/search/docs/fundamentals/creating-helpful-content',
  SEO_STARTER: 'https://developers.google.com/search/docs/fundamentals/seo-starter-guide',
  SPAM_POLICIES: 'https://developers.google.com/search/docs/essentials/spam-policies',
  LOCAL_BUSINESS: 'https://developers.google.com/search/docs/appearance/structured-data/local-business',
  ARTICLE: 'https://developers.google.com/search/docs/appearance/structured-data/article',
  PRODUCT_SNIPPET: 'https://developers.google.com/search/docs/appearance/structured-data/product-snippet',
  MERCHANT_LISTING: 'https://developers.google.com/search/docs/appearance/structured-data/merchant-listing',
  REVIEW_SNIPPET: 'https://developers.google.com/search/docs/appearance/structured-data/review-snippet',
  SCHEMA_PRICE: 'https://schema.org/price',
  LOCALIZED_VERSIONS: 'https://developers.google.com/search/docs/specialty/international/localized-versions',
  OPEN_GRAPH: 'https://ogp.me/',
  LCP: 'https://web.dev/articles/lcp',
  INP: 'https://web.dev/articles/inp',
  CLS: 'https://web.dev/articles/cls',
  LIGHTHOUSE_LCP: 'https://developer.chrome.com/docs/lighthouse/performance/lighthouse-largest-contentful-paint',
  LIGHTHOUSE_TBT: 'https://developer.chrome.com/docs/lighthouse/performance/lighthouse-total-blocking-time',
});

/**
 * What makes a page the same as another: it is `found` under some keys and has `sought` some. Two pages are the same
 * when one is found under a key the other has sought.
 * @typedef {{found: string[], sought: string[]}} DuplicateKeys
 */

/**
 * The keys that make a page's title or description the same as another's, letter case and spacing aside. The first
 * character of a key says what follows it, so that only like is compared with like:
 * - `_` the text in small letters by the rules of the page's language (tr: I and ı, İ and i are the pairs).
 * - `~` the text in small letters by the default rules too, so that a text is the same as itself whatever the languages
 *   of the two pages. A Turkish page can have an English title, and capitals are often made without the rules of a
 *   language (İLETIŞIM). Not compared with `_`: on a Turkish page ILIK is ılık (warm) and not ilik (marrow).
 * - `=` the text as written and `^` its capitals. A text written in capitals is the same as every text whose capitals it
 *   is (STRASSE and Straße, ΤΙΜΕΣ and Τιμές), but two texts are not the same because their capitals are (Maße and Masse).
 *
 * The page's language decides here, unlike in an address (`addressKey` in local.js) or in the words a title shares with
 * a heading (`fold` in sxo/helpers.js), because titles that differ in one letter, like Diş and Dış, name different pages.
 * @param {string} text @param {string|null} lang  The page's `lang`.
 * @returns {DuplicateKeys}
 */
export function sameTextKeys(text, lang) {
  const written = collapseWhitespace(text);
  const language = caseLanguage(lang);
  const capitals = written.toLocaleUpperCase(language);
  const small = [`_${written.toLocaleLowerCase(language)}`, `~${written.toLowerCase()}`];
  return { found: [...small, `=${written}`, `^${capitals}`], sought: [...small, `=${capitals}`, `^${written}`] };
}

/**
 * One result per unit: `fail` when another unit that counts is the same by its
 * keys, `pass` otherwise. Failing results list the others that count, sorted, in
 * `related_urls` and carry the extra fields `describe` returns for them.
 * @param {PageRecord[]} units
 * @param {(page: PageRecord) => DuplicateKeys} keysOf
 * @param {(page: PageRecord, others: string[]) => Omit<CheckResult, 'status'|'url'|'related_urls'>} describe
 * @param {(url: string, others: string[]) => string[]} [counted]  Which of the others count for the page at `url`; all by default.
 * @returns {CheckResult[]}
 */
export function duplicateResults(units, keysOf, describe, counted = (_url, others) => others) {
  /** @type {Map<string, string[]>} */
  const groups = new Map();
  for (const page of units) {
    for (const key of keysOf(page).found) {
      const group = groups.get(key);
      if (group) group.push(page.url);
      else groups.set(key, [page.url]);
    }
  }
  return units.map((page) => {
    const same = new Set(keysOf(page).sought.flatMap((key) => groups.get(key) ?? []));
    const others = counted(page.url, [...same].filter((url) => url !== page.url).sort());
    if (others.length === 0) return { status: 'pass', url: page.url };
    return { status: 'fail', url: page.url, related_urls: others, ...describe(page, others) };
  });
}

/**
 * "1 other page uses" / "3 other pages use": the count with the verb in agreement.
 * @param {number} count
 * @param {string} singular  The verb after one page, for example "uses".
 * @param {string} pluralVerb  The verb after several, for example "use".
 * @returns {string}
 */
export function otherPages(count, singular, pluralVerb) {
  return count === 1 ? `1 other page ${singular}` : `${count} other pages ${pluralVerb}`;
}
