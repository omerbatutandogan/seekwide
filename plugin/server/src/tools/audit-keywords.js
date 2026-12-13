// What audit_run collects for the seo module's keyword checks (seo.keywords.*)
// before they run: the searches the site profile names (page_targets,
// target_queries) and its brand names, the searches of the stored Search
// Console import, and the queries of its exports filtered to one page, whose
// top query becomes that page's target. Nothing is requested from the network.
// A missing import is normal; a damaged one, or a profile that cannot be read,
// is a note.

/** @import { CrawlResult, PageQueries, PageTarget, Profile, SearchQueryRow } from '../types.js' */
/** @import { PageImport } from '../imports/parse.js' */
/** @import { ToolDeps } from './index.js' */

import { log } from '../log.js';
import { auditAddress } from '../imports/match.js';
import { profileSite } from '../util/profile-site.js';
import { isBrandSearch, searchKey, significantWords } from '../util/search-words.js';

export const KEYWORDS_PROFILE_UNREADABLE = 'The site profile could not be read, so the keyword checks (seo.keywords.*) used none of its page targets, target queries or brand names.';
export const KEYWORDS_OTHER_SITE =
  "The site profile names searches (page_targets or target_queries), but its site_url is not this site, so the keyword checks (seo.keywords.*) did not use them. To use them, set this site's address as site_url with /seekwide:setup in this site's folder.";
export const SEARCH_IMPORT_UNREADABLE = 'The imported Search Console data could not be read, so the keyword checks (seo.keywords.*) did not use its searches.';
export const PAGE_IMPORTS_UNREADABLE = 'The imported Search Console exports filtered to single pages could not be read, so the keyword checks (seo.keywords.*) did not use their searches.';
/** Searches a page has at most: the profile's first, then the top query of the page's export. */
export const TARGETS_PER_PAGE = 2;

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
 * @property {string[]} notes
 */

/** @type {KeywordsCollected} */
const NONE = Object.freeze({
  pageTargets: [], pageQueries: [], searchQueries: [], targetQueries: [], brands: [],
  pageTargetsReason: undefined, searchQueriesReason: undefined, pageQueriesReason: undefined, notes: [],
});

/**
 * The searches a profile names, when it speaks for the audited site (`profileSite`, as the apps and the AI policy).
 * A page target's address on the deployed site of a local crawl is read as the same path on the local server.
 * @param {Profile|null} profile
 * @param {CrawlResult} crawl
 * @returns {{pageTargets: PageTarget[], targetQueries: string[], brands: string[], note: string|null}}
 */
export function keywordsFor(profile, crawl) {
  const named = (profile?.page_targets?.length ?? 0) > 0 || (profile?.target_queries?.length ?? 0) > 0;
  if (profile === null || profileSite(profile.site_url, crawl) !== 'site') {
    return { pageTargets: [], targetQueries: [], brands: [], note: named ? KEYWORDS_OTHER_SITE : null };
  }
  const origins = { local: crawl.site_origin, deployed: crawl.options.deployed_origin ?? null };
  return {
    pageTargets: (profile.page_targets ?? []).map((target) => ({ url: auditAddress(target.url, origins), query: target.query, source: /** @type {const} */ ('profile') })),
    targetQueries: profile.target_queries ?? [],
    brands: [profile.brand.name, ...(profile.brand.alternate_names ?? [])],
    note: null,
  };
}

/**
 * The page exports whose page is on the audited site (by `siteKey`, as the profile's site), under the address the
 * audit uses for the page; the first of two that land on one address is kept.
 * @param {PageImport[]} entries
 * @param {CrawlResult} crawl
 * @returns {PageQueries[]}
 */
export function pageQueriesFor(entries, crawl) {
  const origins = { local: crawl.site_origin, deployed: crawl.options.deployed_origin ?? null };
  /** @type {Map<string, PageQueries>} */
  const byUrl = new Map();
  for (const entry of entries) {
    if (profileSite(entry.url, crawl) !== 'site') continue;
    const url = auditAddress(entry.url, origins);
    if (byUrl.has(url)) continue;
    byUrl.set(url, { url, queries: entry.queries.map((row) => ({ query: row.query, clicks: row.clicks, impressions: row.impressions, position: row.position })) });
  }
  return [...byUrl.values()];
}

/**
 * The profile's page targets, then, for each page export, its query with the most impressions that names no brand and
 * has a significant word, unless the page already has `TARGETS_PER_PAGE` targets or one with the same search (folded).
 * @param {PageTarget[]} fromProfile
 * @param {PageQueries[]} pageQueries
 * @param {string[]} brands
 * @returns {PageTarget[]}
 */
export function withImportedTargets(fromProfile, pageQueries, brands) {
  const targets = [...fromProfile];
  for (const { url, queries } of pageQueries) {
    const top = queries
      .filter((row) => !isBrandSearch(row.query, brands) && significantWords(row.query).length > 0)
      .sort((a, b) => b.impressions - a.impressions || b.clicks - a.clicks || (a.query < b.query ? -1 : a.query > b.query ? 1 : 0))[0];
    if (top === undefined) continue;
    const own = targets.filter((target) => target.url === url);
    if (own.length >= TARGETS_PER_PAGE || own.some((target) => searchKey(target.query) === searchKey(top.query))) continue;
    targets.push({ url, query: top.query, source: 'search_console', impressions: top.impressions, position: top.position });
  }
  return targets;
}

/**
 * The note for a store that could not be read. A store error names the file and the problem, never a value from it;
 * anything else is the plugin's fault and is logged.
 * @param {unknown} error
 * @param {string} base
 * @param {string} what  For the log.
 */
function storeNote(error, base, what) {
  const coded = typeof /** @type {{code?: unknown}} */ (error)?.code === 'string' && error instanceof Error;
  if (!coded) log.error(`${what} read failed`, { message: error instanceof Error ? error.message : String(error) });
  return coded ? `${base} ${error.message}` : base;
}

/**
 * Read the profile and the stored Search Console imports for the keyword checks. Never throws.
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

  /** @type {SearchQueryRow[]} */
  let searchQueries = [];
  let importNote = null;
  try {
    const data = await deps.loadSearchImport(projectDir, 'google_search_console');
    searchQueries = data === null ? [] : data.queries.map((row) => ({ query: row.query, clicks: row.clicks, impressions: row.impressions, position: row.position }));
  } catch (error) {
    importNote = storeNote(error, SEARCH_IMPORT_UNREADABLE, 'search import');
    notes.push(importNote);
  }

  /** @type {PageQueries[]} */
  let pageQueries = [];
  let pagesNote = null;
  try {
    pageQueries = pageQueriesFor(await deps.loadPageImports(projectDir), crawl);
  } catch (error) {
    pagesNote = storeNote(error, PAGE_IMPORTS_UNREADABLE, 'page imports');
    notes.push(pagesNote);
  }
  return {
    ...fromProfile,
    pageTargets: withImportedTargets(fromProfile.pageTargets, pageQueries, fromProfile.brands),
    pageQueries,
    searchQueries,
    pageTargetsReason: [profileNote, pagesNote].filter((note) => note !== null).join(' ') || undefined,
    searchQueriesReason: [profileNote, importNote].filter((note) => note !== null).join(' ') || undefined,
    pageQueriesReason: pagesNote ?? undefined,
    notes,
  };
}
