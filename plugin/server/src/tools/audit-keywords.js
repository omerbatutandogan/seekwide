// What audit_run collects for the seo module's keyword checks (seo.keywords.*)
// before they run: the searches the site profile names (page_targets,
// target_queries) and its brand names, the searches of the stored Search
// Console import, the queries of its exports filtered to one page, whose top
// query becomes that page's target, and the keywords of a Bing Keyword Research
// import. Nothing is requested from the network. A missing import is normal; a
// damaged one, or a profile that cannot be read, is a note.

/** @import { CrawlResult, KeywordRow, PageQueries, PageTarget, Profile, SearchQueryRow } from '../types.js' */
/** @import { PageImport } from '../imports/parse.js' */
/** @import { ToolDeps } from './index.js' */

import { log } from '../log.js';
import { auditAddress } from '../imports/match.js';
import { profileSite, siteKey } from '../util/profile-site.js';
import { isBrandSearch, searchKey, significantWords } from '../util/search-words.js';
import { normalizeUrl } from '../util/url.js';

/** Said when the crawl was made before rule set 0.3.7, so internal link suggestions read only the start of each page. */
export const KEYWORDS_OLD_CRAWL =
  'This crawl was made before rule set 0.3.7, so seo.keywords.unlinked_mention read only the first 2,000 characters of each page; crawl again for complete internal link suggestions.';

export const KEYWORDS_PROFILE_UNREADABLE = 'The site profile could not be read, so the keyword checks (seo.keywords.*) used none of its page targets, target queries or brand names.';
export const KEYWORDS_OTHER_SITE =
  "The site profile names searches (page_targets or target_queries), but its site_url is not this site, so the keyword checks (seo.keywords.*) did not use them. To use them, set this site's address as site_url with /seekwide:setup in this site's folder.";
export const SEARCH_IMPORT_UNREADABLE = 'The imported Search Console data could not be read, so the keyword checks (seo.keywords.*) did not use its searches.';
export const PAGE_IMPORTS_UNREADABLE = 'The imported Search Console exports filtered to single pages could not be read, so the keyword checks (seo.keywords.*) did not use their searches.';
export const KEYWORD_IMPORT_UNREADABLE = 'The imported Keyword Research export of Bing Webmaster Tools could not be read, so seo.keywords.researched_without_page did not use its keywords.';
export const SEARCH_IMPORT_NO_QUERIES =
  'The imported Search Console export has no searches (it was imported by an older version of Seekwide, or the export had no table of queries), so the keyword checks (seo.keywords.*) used none from it. Import the export again with search_data_import to use them.';
export const SEARCH_IMPORT_OTHER_SITE =
  'The imported Search Console export lists no page of this site, so the keyword checks (seo.keywords.*) did not use its searches. Import this site\'s export with search_data_import to use them.';
/** Searches a page has at most: the profile's first, then the top query of the page's export. */
export const TARGETS_PER_PAGE = 2;

/** @param {number} n */
const pagesText = (n) => (n === 1 ? '1 page' : `${n} pages`);
/** @param {number} n */
export const targetsDroppedNote = (n) =>
  `The site profile names more than ${TARGETS_PER_PAGE} searches for ${pagesText(n)} in page_targets; the keyword checks (seo.keywords.*) used the first ${TARGETS_PER_PAGE} of each.`;
/** @param {number} n */
export const targetsNotCrawledNote = (n) =>
  `${n === 1 ? '1 page target' : `${n} page targets`} of the site profile name${n === 1 ? 's' : ''} a page this crawl did not reach, so the keyword checks (seo.keywords.*) did not check ${n === 1 ? 'it' : 'them'}. Compare the addresses in page_targets (profile_get) with the site's pages.`;

/**
 * The address the audit uses for a page of the audited site: an address on the crawled origin under another scheme
 * or with or without "www." (the same site, by `siteKey`, as `profileSite` reads it) is read on the crawled origin,
 * and one on the deployed site of a local crawl as the same path on the local server.
 * @param {string} url
 * @param {CrawlResult} crawl
 * @returns {string}
 */
export function auditUrl(url, crawl) {
  const origins = { local: crawl.site_origin, deployed: crawl.options.deployed_origin ?? null };
  let address = url;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  const key = siteKey(url);
  for (const origin of [origins.deployed, origins.local]) {
    if (origin === null || key === null || parsed.origin === origin || siteKey(origin) !== key) continue;
    address = normalizeUrl(`${origin}${parsed.pathname}${parsed.search}`) ?? url;
    break;
  }
  return auditAddress(address, origins);
}

/**
 * @typedef {Object} KeywordsCollected
 * @property {PageTarget[]} pageTargets
 * @property {PageQueries[]} pageQueries
 * @property {SearchQueryRow[]} searchQueries
 * @property {string[]} targetQueries
 * @property {string[]} brands
 * @property {string|undefined} pageTargetsReason    Why there are no page targets, when something went wrong.
 * @property {string|undefined} searchQueriesReason  Why there are no searches, when something went wrong.
 * @property {string|undefined} pageQueriesReason    Why there are no page exports, when something went wrong.
 * @property {KeywordRow[]} keywordResearch
 * @property {string|undefined} keywordResearchReason  Why there are no researched keywords, when something went wrong.
 * @property {string[]} notes
 */

/** @type {KeywordsCollected} */
const NONE = Object.freeze({
  pageTargets: [], pageQueries: [], searchQueries: [], targetQueries: [], brands: [], keywordResearch: [],
  pageTargetsReason: undefined, searchQueriesReason: undefined, pageQueriesReason: undefined, keywordResearchReason: undefined, notes: [],
});

/**
 * The searches a profile names, when it speaks for the audited site (`profileSite`, as the apps and the AI policy).
 * A page target's address is read as `auditUrl` reads it.
 * @param {Profile|null} profile
 * @param {CrawlResult} crawl
 * @returns {{pageTargets: PageTarget[], targetQueries: string[], brands: string[], note: string|null}}
 */
export function keywordsFor(profile, crawl) {
  const named = (profile?.page_targets?.length ?? 0) > 0 || (profile?.target_queries?.length ?? 0) > 0;
  if (profile === null || profileSite(profile.site_url, crawl) !== 'site') {
    return { pageTargets: [], targetQueries: [], brands: [], note: named ? KEYWORDS_OTHER_SITE : null };
  }
  return {
    pageTargets: (profile.page_targets ?? []).map((target) => ({ url: auditUrl(target.url, crawl), query: target.query, source: /** @type {const} */ ('profile') })),
    targetQueries: profile.target_queries ?? [],
    brands: [profile.brand.name, ...(profile.brand.alternate_names ?? [])],
    note: null,
  };
}

/**
 * The page exports whose page is on the audited site (by `siteKey`, as the profile's site), under the address the
 * audit uses for the page (`auditUrl`); the first of two that land on one address is kept.
 * @param {PageImport[]} entries
 * @param {CrawlResult} crawl
 * @returns {PageQueries[]}
 */
export function pageQueriesFor(entries, crawl) {
  /** @type {Map<string, PageQueries>} */
  const byUrl = new Map();
  for (const entry of entries) {
    if (profileSite(entry.url, crawl) !== 'site') continue;
    const url = auditUrl(entry.url, crawl);
    if (byUrl.has(url)) continue;
    byUrl.set(url, { url, queries: entry.queries.map((row) => ({ query: row.query, clicks: row.clicks, impressions: row.impressions, position: row.position })) });
  }
  return [...byUrl.values()];
}

/**
 * The profile's page targets, at most `TARGETS_PER_PAGE` a page (the first ones), then, for each page export, its
 * query with the most impressions that names no brand and has a significant word, unless the page already has
 * `TARGETS_PER_PAGE` targets or one with the same search (folded).
 * @param {PageTarget[]} fromProfile
 * @param {PageQueries[]} pageQueries
 * @param {string[]} brands
 * @returns {{targets: PageTarget[], dropped: number}}  `dropped`: the pages whose profile targets were cut.
 */
export function withImportedTargets(fromProfile, pageQueries, brands) {
  /** @type {PageTarget[]} */
  const targets = [];
  /** @type {Set<string>} */
  const cut = new Set();
  /** @param {string} url */
  const own = (url) => targets.filter((target) => target.url === url);
  for (const target of fromProfile) {
    if (own(target.url).length >= TARGETS_PER_PAGE) cut.add(target.url);
    else targets.push(target);
  }
  for (const { url, queries } of pageQueries) {
    const top = queries
      .filter((row) => !isBrandSearch(row.query, brands) && significantWords(row.query).length > 0)
      .sort((a, b) => b.impressions - a.impressions || b.clicks - a.clicks || (a.query < b.query ? -1 : a.query > b.query ? 1 : 0))[0];
    if (top === undefined) continue;
    const already = own(url);
    if (already.length >= TARGETS_PER_PAGE || already.some((target) => searchKey(target.query) === searchKey(top.query))) continue;
    targets.push({ url, query: top.query, source: 'search_console', impressions: top.impressions, position: top.position });
  }
  return { targets, dropped: cut.size };
}

/**
 * The note for a store that could not be read. A store error names the file and the problem, never a value from it;
 * an error of the file system (it has a `syscall`, and names the absolute path) gets a fixed sentence naming the
 * file relative to the project; anything else is the plugin's fault and is logged.
 * @param {unknown} error
 * @param {string} base
 * @param {string} file  The store file, relative to the project.
 * @param {string} what  For the log.
 */
function storeNote(error, base, file, what) {
  const code = /** @type {{code?: unknown}} */ (error)?.code;
  if (typeof code !== 'string' || !(error instanceof Error)) {
    log.error(`${what} read failed`, { message: error instanceof Error ? error.message : String(error) });
    return base;
  }
  if ('syscall' in error || 'errno' in error) return `${base} ${file} could not be read (${code}).`;
  return `${base} ${error.message}`;
}

/**
 * Whether a site-wide Search Console import is of the audited site: one of its pages is on the site (by `siteKey`,
 * as `profileSite` reads the profile's site).
 * @param {{pages: {url: string}[]}} data
 * @param {CrawlResult} crawl
 */
export function importOnSite(data, crawl) {
  return data.pages.some((page) => profileSite(page.url, crawl) === 'site');
}

/**
 * Read the profile and the stored imports for the keyword checks. Never throws.
 * @param {ToolDeps} deps
 * @param {CrawlResult} crawl
 * @param {string} projectDir
 * @param {{requested: boolean}} options  Whether the seo module runs.
 * @returns {Promise<KeywordsCollected>}
 */
export async function collectKeywords(deps, crawl, projectDir, { requested }) {
  if (!requested) return NONE;
  /** @type {string[]} */
  const notes = [];
  let profileNote = null;
  let fromProfile = { pageTargets: /** @type {PageTarget[]} */ ([]), targetQueries: /** @type {string[]} */ ([]), brands: /** @type {string[]} */ ([]) };
  try {
    const { note, ...found } = keywordsFor(await deps.readProfile(projectDir), crawl);
    fromProfile = found;
    profileNote = note;
  } catch {
    profileNote = KEYWORDS_PROFILE_UNREADABLE;
  }
  if (profileNote !== null) notes.push(profileNote);
  const crawled = new Set(crawl.pages.map((page) => page.url));
  const notCrawled = fromProfile.pageTargets.filter((target) => !crawled.has(target.url)).length;
  if (notCrawled > 0) notes.push(targetsNotCrawledNote(notCrawled));

  /** @type {SearchQueryRow[]} */
  let searchQueries = [];
  let importNote = null;
  try {
    const data = await deps.loadSearchImport(projectDir, 'google_search_console');
    if (data !== null && data.queries.length === 0) {
      // Version 1 was stored before queries were kept: not damaged, but it gives no search.
      importNote = SEARCH_IMPORT_NO_QUERIES;
      notes.push(importNote);
    } else if (data !== null && !importOnSite(data, crawl)) {
      // Another site's export: the checks behave as without it.
      notes.push(SEARCH_IMPORT_OTHER_SITE);
    } else {
      searchQueries = data === null ? [] : data.queries.map((row) => ({ query: row.query, clicks: row.clicks, impressions: row.impressions, position: row.position }));
    }
  } catch (error) {
    importNote = storeNote(error, SEARCH_IMPORT_UNREADABLE, '.seekwide/imports/google_search_console.json', 'search import');
    notes.push(importNote);
  }

  /** @type {PageQueries[]} */
  let pageQueries = [];
  let pagesNote = null;
  try {
    pageQueries = pageQueriesFor(await deps.loadPageImports(projectDir), crawl);
  } catch (error) {
    pagesNote = storeNote(error, PAGE_IMPORTS_UNREADABLE, '.seekwide/imports/google_search_console_pages.json', 'page imports');
    notes.push(pagesNote);
  }

  /** @type {KeywordRow[]} */
  let keywordResearch = [];
  let researchNote = null;
  try {
    const data = await deps.loadKeywordImport(projectDir, 'bing_keyword_research');
    keywordResearch = data === null ? [] : data.keywords.map((row) => ({ keyword: row.keyword, impressions: row.impressions, trend: row.trend }));
  } catch (error) {
    researchNote = storeNote(error, KEYWORD_IMPORT_UNREADABLE, '.seekwide/imports/bing_keyword_research.json', 'keyword import');
    notes.push(researchNote);
  }

  const { targets, dropped } = withImportedTargets(fromProfile.pageTargets, pageQueries, fromProfile.brands);
  if (dropped > 0) notes.push(targetsDroppedNote(dropped));
  // A crawl made before rule set 0.3.7 kept no body_text: seo.keywords.unlinked_mention reads its excerpts.
  if (targets.length > 0 && crawl.pages.some((page) => page.is_html && page.body_text === undefined)) notes.push(KEYWORDS_OLD_CRAWL);
  return {
    ...fromProfile,
    pageTargets: targets,
    pageQueries,
    searchQueries,
    keywordResearch,
    pageTargetsReason: [profileNote, pagesNote].filter((note) => note !== null).join(' ') || undefined,
    searchQueriesReason: [profileNote, importNote].filter((note) => note !== null).join(' ') || undefined,
    pageQueriesReason: pagesNote ?? undefined,
    keywordResearchReason: researchNote ?? undefined,
    notes,
  };
}
