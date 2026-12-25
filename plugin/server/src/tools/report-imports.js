// The stored imports a report shows, with what its parts need beside them: the
// pages of the audit, the project profile and the import they are compared with.

/** @import { CrawlResult, Profile, Run } from '../types.js' */
/** @import { SearchImport } from '../imports/parse.js' */
/** @import { ToolDeps } from './index.js' */

import { AI_SOURCES } from '../imports/ai-data.js';
import { KEYWORD_SOURCES } from '../imports/keywords-data.js';
import { LINK_SOURCES } from '../imports/links-data.js';
import { matchPages } from '../imports/match.js';
import { IMPORT_SOURCES } from '../imports/parse.js';
import { REACH_SOURCES } from '../imports/reach-data.js';
import { REVIEW_SOURCES } from '../imports/reviews-data.js';
import { SOCIAL_SOURCES } from '../imports/social-data.js';
import { TRENDS_SOURCES } from '../imports/trends-data.js';
import { YOUTUBE_SOURCES } from '../imports/youtube-data.js';
import { ToolError } from '../mcp/stdio.js';
import { KEYWORDS_GOOGLE_OTHER_SITE, KEYWORDS_GOOGLE_UNREADABLE, pagePlaces } from '../report/keywords.js';
import { linkStates } from '../report/links.js';
import { TRENDS_UNREADABLE } from '../report/trends.js';
import { siteKey } from '../util/profile-site.js';
import { isUnreadableImport, withStoreErrors } from './common.js';
import { crawlOfRun } from './search-data.js';

/**
 * The parts of a report that show imported data, by the name of their report option; a part without an import is an
 * empty list or null.
 *
 * Guarantees: without named sources every stored import is shown. A source the call names and the project does not have
 * is a ToolError, and so is a damaged import the report shows, except that of Google Trends: its part says so instead, as
 * the keywords do about a damaged Search Console import read only to compare them with. The order of the loads below
 * decides which error is reported when several imports are missing or damaged: the first.
 * @param {ToolDeps} deps
 * @param {string} projectDir
 * @param {Run} run
 * @param {Profile|null} profile
 * @param {string[]|undefined} searchData  The sources the call names, if it names any.
 */
export async function reportImports(deps, projectDir, run, profile, searchData) {
  const named = searchData === undefined ? null : new Set(searchData);
  const searches = await importsToShow(named, IMPORT_SOURCES, (source) => deps.loadSearchImport(projectDir, source),
    (source) => `No search data from ${source} was imported into this project. Import the export with search_data_import, or leave it out of search_data.`);
  const aiSearch = await importsToShow(named, AI_SOURCES, (source) => deps.loadAiImport(projectDir, source),
    (source) => `No AI report from ${source} was imported into this project. Import the export with search_data_import, or leave it out of search_data.`);
  const linkTables = await importsToShow(named, LINK_SOURCES, (source) => deps.loadLinkImport(projectDir, source),
    (source) => `No Links report table from ${source} was imported into this project. Import the export with search_data_import, or leave it out of search_data.`);
  // A kind with a single source has one import at most.
  const [reviews = null] = await importsToShow(named, REVIEW_SOURCES, (source) => deps.loadReviewImport(projectDir, source),
    (source) => `No reviews report from ${source} was imported into this project. Import it with search_data_import, or leave it out of search_data.`);
  const youtube = await importsToShow(named, YOUTUBE_SOURCES, (source) => deps.loadYoutubeImport(projectDir, source),
    (source) => `No YouTube Studio export from ${source} was imported into this project. Import it with search_data_import, or leave it out of search_data.`);
  const [social = null] = await importsToShow(named, SOCIAL_SOURCES, (source) => deps.loadSocialImport(projectDir, source),
    (source) => `No table of social search terms (${source}) was imported into this project. Import it with search_data_import, or leave it out of search_data.`);
  const reach = await importsToShow(named, REACH_SOURCES, (source) => deps.loadReachImport(projectDir, source),
    (source) => `No export from ${source} was imported into this project. Import it with search_data_import, or leave it out of search_data.`);
  const [keywords = null] = await importsToShow(named, KEYWORD_SOURCES, (source) => deps.loadKeywordImport(projectDir, source),
    (source) => `No Keyword Research export (${source}) was imported into this project. Import it with search_data_import, or leave it out of search_data.`);
  const [trends = null] = await importsToShow(named, TRENDS_SOURCES, () => trendsPart(deps, projectDir),
    (source) => `No Google Trends related searches (${source}) were imported into this project. Import them with search_data_import, or leave them out of search_data.`);

  // Read only when a part needs it: a stored crawl can be large.
  const needsCrawl = searches.length > 0 || keywords !== null || linkTables.some((data) => data.targets.length > 0);
  const crawl = needsCrawl ? await crawlOfRun(deps, run) : null;
  // The brand's names count brand searches apart; the target queries are looked up in the export's queries.
  const terms = { brands: profile?.brand ? [profile.brand.name, ...(profile.brand.alternate_names ?? [])] : [], targets: profile?.target_queries ?? [] };
  return {
    search: searches.map((data) => ({ data, match: matchPages(data, run, crawl), terms })),
    aiSearch,
    links: linkTables.map((data) => ({ data, states: data.targets.length > 0 ? linkStates(data, run, crawl) : null })),
    reviews: reviews === null ? null : { data: reviews, declared: profile?.apps?.android?.packages ?? null },
    youtube,
    social,
    reach,
    keywords: keywords === null ? null : {
      data: keywords,
      ...(await googleComparison(deps, projectDir, searches, siteKeys(run, crawl))),
      places: crawl === null ? null : pagePlaces(crawl),
    },
    trends,
  };
}

/**
 * The stored imports of one kind that the report shows: those the call names, or without named sources all there are.
 * @template {string} S
 * @template T
 * @param {Set<string>|null} named  The sources the call names, of every kind, or null.
 * @param {readonly S[]} sources  The sources of the kind.
 * @param {(source: S) => Promise<T|null>} load
 * @param {(source: S) => string} notImported  The error about a source the call names and the project does not have.
 * @returns {Promise<T[]>}
 */
async function importsToShow(named, sources, load, notImported) {
  /** @type {T[]} */
  const found = [];
  for (const source of sources) {
    if (named !== null && !named.has(source)) continue;
    const data = await withStoreErrors(() => load(source));
    if (data !== null) found.push(data);
    else if (named !== null) throw new ToolError(notImported(source));
  }
  return found;
}

/**
 * The Google Trends part, or null without an import. A damaged import must not stop the report: the part says it was left out.
 * @param {ToolDeps} deps
 * @param {string} projectDir
 */
async function trendsPart(deps, projectDir) {
  try {
    const data = await deps.loadTrendsImport(projectDir);
    return data === null ? null : { data, note: null };
  } catch (error) {
    if (!isUnreadableImport(error)) throw error;
    return { data: null, note: TRENDS_UNREADABLE };
  }
}

/**
 * What the keywords are compared with: the site-wide Search Console import, whichever sources the report shows. Null
 * without one; `googleNote` says why when there is one that is not used.
 * @param {ToolDeps} deps
 * @param {string} projectDir
 * @param {SearchImport[]} shown  The search imports already read for the report.
 * @param {ReturnType<typeof siteKeys>} ownSite
 * @returns {Promise<{google: SearchImport|null, googleNote: string|null}>}
 */
async function googleComparison(deps, projectDir, shown, ownSite) {
  let google = shown.find((data) => data.source === 'google_search_console') ?? null;
  if (google === null) {
    try {
      google = await deps.loadSearchImport(projectDir, 'google_search_console');
    } catch {
      // A damaged import must not stop the report: the part says the comparison was not made.
      return { google: null, googleNote: KEYWORDS_GOOGLE_UNREADABLE };
    }
  }
  // Another site's export is not compared, as the keyword checks do not use it: none of its pages is on the audited site.
  if (google !== null && google.queries.length > 0 && !google.pages.some((page) => ownSite.has(siteKey(page.url)))) {
    return { google: null, googleNote: KEYWORDS_GOOGLE_OTHER_SITE };
  }
  return { google, googleNote: null };
}

/**
 * The addresses of the audited site, the deployed one included, as `siteKey` writes them: `profileSite` reads the
 * profile's site the same way.
 * @param {Run} run
 * @param {CrawlResult|null} crawl
 */
function siteKeys(run, crawl) {
  const addresses = [run.site_origin, run.start_url, run.repo?.deployed_origin, crawl?.options.deployed_origin];
  return new Set(addresses.filter((value) => typeof value === 'string').map((value) => siteKey(/** @type {string} */ (value))));
}

/**
 * The sources of the imports a report shows, in the order `reportImports` loads them. A damaged Google Trends import is
 * not among them: its part has a note instead of data.
 * @param {Awaited<ReturnType<typeof reportImports>>} parts
 * @returns {string[]}
 */
export function shownSources({ search, aiSearch, links, reviews, youtube, social, reach, keywords, trends }) {
  const shown = [
    ...search.map((entry) => entry.data), ...aiSearch, ...links.map((entry) => entry.data), reviews?.data,
    ...youtube, social, ...reach, keywords?.data, trends?.data,
  ];
  return shown.filter((data) => data !== undefined && data !== null).map((data) => data.source);
}
