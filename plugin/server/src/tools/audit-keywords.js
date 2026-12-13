// What audit_run collects for the seo module's keyword checks (seo.keywords.*)
// before they run: the searches the site profile names (page_targets,
// target_queries) and its brand names, and the searches of the stored Search
// Console import. Nothing is requested from the network. A missing import is
// normal; a damaged one, or a profile that cannot be read, is a note.

/** @import { CrawlResult, PageTarget, Profile, SearchQueryRow } from '../types.js' */
/** @import { ToolDeps } from './index.js' */

import { log } from '../log.js';
import { auditAddress } from '../imports/match.js';
import { profileSite } from '../util/profile-site.js';

export const KEYWORDS_PROFILE_UNREADABLE = 'The site profile could not be read, so the keyword checks (seo.keywords.*) used none of its page targets, target queries or brand names.';
export const KEYWORDS_OTHER_SITE =
  "The site profile names searches (page_targets or target_queries), but its site_url is not this site, so the keyword checks (seo.keywords.*) did not use them. To use them, set this site's address as site_url with /seekwide:setup in this site's folder.";
export const SEARCH_IMPORT_UNREADABLE = 'The imported Search Console data could not be read, so the keyword checks (seo.keywords.*) did not use its searches.';

/**
 * @typedef {Object} KeywordsCollected
 * @property {PageTarget[]} pageTargets
 * @property {SearchQueryRow[]} searchQueries
 * @property {string[]} targetQueries
 * @property {string[]} brands
 * @property {string|undefined} pageTargetsReason    Why there are no page targets, when something went wrong.
 * @property {string|undefined} searchQueriesReason  Why there are no searches, when something went wrong.
 * @property {string[]} notes
 */

/** @type {KeywordsCollected} */
const NONE = Object.freeze({ pageTargets: [], searchQueries: [], targetQueries: [], brands: [], pageTargetsReason: undefined, searchQueriesReason: undefined, notes: [] });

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
    pageTargets: (profile.page_targets ?? []).map((target) => ({ url: auditAddress(target.url, origins), query: target.query })),
    targetQueries: profile.target_queries ?? [],
    brands: [profile.brand.name, ...(profile.brand.alternate_names ?? [])],
    note: null,
  };
}

/**
 * Read the profile and the stored Search Console import for the keyword checks. Never throws.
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
    // A store error names the file and the problem, never a value from it; anything else is the plugin's fault.
    const coded = typeof /** @type {{code?: unknown}} */ (error)?.code === 'string' && error instanceof Error;
    if (!coded) log.error('search import read failed', { message: error instanceof Error ? error.message : String(error) });
    importNote = coded ? `${SEARCH_IMPORT_UNREADABLE} ${error.message}` : SEARCH_IMPORT_UNREADABLE;
    notes.push(importNote);
  }
  return {
    ...fromProfile,
    searchQueries,
    pageTargetsReason: profileNote ?? undefined,
    searchQueriesReason: [profileNote, importNote].filter((note) => note !== null).join(' ') || undefined,
    notes,
  };
}
