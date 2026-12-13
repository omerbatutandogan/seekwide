// Whether pages use the words people search for, where it matters (rule set
// 0.3.6). Information only: weight 0, never scored. The searches come from the
// site profile (page_targets, target_queries), from the stored Search Console
// imports (site-wide, and filtered to single pages) and from a Bing Keyword
// Research import; how words are compared is in util/search-words.js. Pure.

/** @import { CheckDef, CheckResult, PageRecord, PageTarget } from '../../types.js' */

import { trendDirection } from '../../imports/keywords-data.js';
import { firstNonEmpty } from '../page-helpers.js';
import { hasAllWords, hasPhrase, isBrandSearch, searchKey, significantWords, words } from '../../util/search-words.js';
import { clip } from '../../util/strings.js';
import { DOCS, SEO } from './common.js';

/** The day TITLE and SEO_STARTER were read for these checks. */
const VERIFIED = '2026-12-13';
/** Characters of a search shown in evidence. */
const QUERY_SHOWN = 100;
/** Imported searches with fewer impressions are not candidates of `search_without_page`. */
export const MIN_IMPRESSIONS = 50;
/** Searches listed in the evidence of `search_without_page`. */
export const SEARCHES_LISTED = 10;
/** Results of `unlinked_mention`, at most. */
export const MENTIONS_MAX = 50;
/** A query counts as a page's in `shared_query` with at least this many impressions on it. */
export const SHARED_MIN_IMPRESSIONS = 10;
/** Other pages named in the evidence of `shared_query`. */
export const SHARED_OTHERS_LISTED = 5;
/** Characters of another page's address shown in the evidence of `shared_query`. */
const URL_SHOWN = 200;
/** Results of `shared_query`, at most. */
export const SHARED_MAX = 50;
/** Keywords listed in the evidence of `researched_without_page`. */
export const RESEARCHED_LISTED = 10;

/** Where the page targets come from, for the descriptions. */
const TARGETS =
  'page_targets in the site profile, or the query with the most impressions, not a brand search, of a Search Console export filtered to the page; ' +
  'the profile\'s come first and a page has at most two';

const COMPARED =
  'Words are compared in lower case without accents; words under three characters that hold no digit and common English and Turkish function words are left out, ' +
  'and there is no stemming, so a plural or another ending is another word.';

/** Fields that are the same for every keyword check. */
const KEYWORDS = Object.freeze({
  ...SEO,
  last_verified: VERIFIED,
  severity: /** @type {const} */ ('info'),
  weight: 0,
  confidence: /** @type {const} */ ('likely'),
});

/**
 * Where a page target came from, for the evidence: the profile, or a Search Console export filtered to the page with
 * the query's impressions and average position there.
 * @param {PageTarget} target
 */
const targetSource = (target) => target.source === 'search_console'
  ? { source: 'search_console', impressions: target.impressions ?? 0, position: target.position ?? null }
  : { source: 'profile' };

/** @param {PageRecord} page */
const firstH1 = (page) => firstNonEmpty(page.headings.filter((heading) => heading.level === 1).map((heading) => heading.text));

/**
 * The indexable crawled page each page target is about, with the target's significant words; a target whose page was
 * not crawled or is not indexable, or whose search has no significant word, is left out, and so is the same search
 * named twice for one page.
 * @param {import('../../types.js').CheckContext} ctx
 * @returns {{page: PageRecord, target: PageTarget, wanted: string[]}[]}
 */
function targetedPages(ctx) {
  const seen = new Set();
  /** @type {{page: PageRecord, target: PageTarget, wanted: string[]}[]} */
  const out = [];
  for (const target of ctx.pageTargets) {
    const page = ctx.resolve(target.url);
    const wanted = significantWords(target.query);
    if (!page || !page.indexability.indexable || wanted.length === 0) continue;
    const key = `${page.url}\n${[...new Set(wanted)].sort().join(' ')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ page, target, wanted });
  }
  return out;
}

/**
 * A check of one place of a targeted page against the page's search.
 * @param {{id: string, title: string, place: string, selector: string, field: string, docRef: string, description: string,
 *   read: (page: PageRecord) => string|null}} spec
 * @returns {CheckDef}
 */
function placeCheck(spec) {
  return {
    ...KEYWORDS,
    id: spec.id,
    title: spec.title,
    description: spec.description,
    impact: 1,
    effort: 1,
    scope: 'page',
    requires: ['page_targets'],
    doc_ref: spec.docRef,
    recommendation:
      `Describe the page in its ${spec.place} in the words people use to look for it, written once and for people. Never repeat the words or add lists of them: Google counts keyword stuffing as spam.`,
    run(ctx) {
      /** @type {CheckResult[]} */
      const results = [];
      for (const { page, target, wanted } of targetedPages(ctx)) {
        const text = spec.read(page);
        if (text === null) continue;
        results.push(hasAllWords(new Set(words(text)), wanted) ? { status: 'pass', url: page.url, selector: spec.selector } : {
          status: 'fail', url: page.url, selector: spec.selector,
          evidence: {
            observed: { query: clip(target.query, QUERY_SHOWN), ...targetSource(target), [spec.field]: clip(text, 200) },
            expected: `The words of the search the page is meant for, in its ${spec.place}, written for people`,
          },
        });
      }
      return results;
    },
  };
}

const notInTitle = placeCheck({
  id: 'seo.keywords.target_not_in_title',
  title: 'Title does not use the search the page is meant for',
  place: 'title',
  selector: 'head > title',
  field: 'title',
  docRef: DOCS.TITLE,
  description:
    `Checks each indexable page that has a search it is meant for (${TARGETS}) for a first title that holds every significant word of that search as a whole word. ` +
    `${COMPARED} Google asks for descriptive, concise titles and says there is no reason to have the same words appear several times. ` +
    'Information only: a page can be described well in other words.',
  read: (page) => firstNonEmpty(page.titles),
});

const notInH1 = placeCheck({
  id: 'seo.keywords.target_not_in_h1',
  title: 'Main heading does not use the search the page is meant for',
  place: 'main heading',
  selector: 'h1',
  field: 'h1',
  docRef: DOCS.SEO_STARTER,
  description:
    `Checks each indexable page that has a search it is meant for (${TARGETS}) and that has an <h1> for a first <h1> that holds every significant word of that search as a whole word; a page without one is left to seo.h1.missing. ` +
    `${COMPARED} Google's starter guide asks to think about the words people search for and to use headings that help them find their way. ` +
    'Information only: a page can be described well in other words.',
  read: firstH1,
});

const notInDescription = placeCheck({
  id: 'seo.keywords.target_not_in_description',
  title: 'Meta description does not use the search the page is meant for',
  place: 'meta description',
  selector: 'meta[name=description]',
  field: 'description',
  docRef: DOCS.SEO_STARTER,
  description:
    `Checks each indexable page that has a search it is meant for (${TARGETS}) and that has a meta description for a first one that holds every significant word of that search as a whole word; a page without one is left to seo.meta_description.missing. ` +
    `${COMPARED} Google's starter guide asks for a short description of the most relevant points of the page, and to think about the words people search for. ` +
    'Information only: a page can be described well in other words.',
  read: (page) => firstNonEmpty(page.meta_descriptions),
});

/** A count with thousands separated by commas, as the report writes counts. @param {number} n */
const count = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** @param {number|null|undefined} position */
const hasPosition = (position) => typeof position === 'number' && Number.isFinite(position);

/** @type {CheckDef} */
const searchWithoutPage = {
  ...KEYWORDS,
  id: 'seo.keywords.search_without_page',
  title: 'Searches no crawled page names in its title or main heading',
  description:
    `Lists the searches no indexable crawled page uses in its first title or first <h1>: every target query of the profile, and the searches of the imported Search Console export with ${MIN_IMPRESSIONS} or more impressions that do not name the brand (the profile's brand names). ` +
    `A page uses a search when it holds every significant word of it as a whole word. ${COMPARED} ` +
    `One finding for the site lists up to ${SEARCHES_LISTED} as text: the profile's first, in its order, then the imported ones, most impressions first. ` +
    'Google\'s starter guide asks to think about the words people search for to find your content. Information only: a search can be served by a page that names it in other words, and the crawl can have missed the page.',
  impact: 1,
  effort: 3,
  scope: 'site',
  requires: ['search_queries'],
  doc_ref: DOCS.SEO_STARTER,
  recommendation:
    'For each search that matters to the site, decide which page answers it and say so in that page\'s title and main heading, or write a page about it; never make pages only to hold the words.',
  run(ctx) {
    /** @type {{wanted: string[], shown: string}[]} */
    const candidates = [];
    const seen = new Set();
    /** @param {string} query @param {string} about */
    const add = (query, about) => {
      const wanted = significantWords(query);
      const key = [...new Set(wanted)].sort().join(' ');
      if (wanted.length === 0 || seen.has(key)) return;
      seen.add(key);
      candidates.push({ wanted, shown: `“${clip(query, QUERY_SHOWN)}” (${about})` });
    };
    // The profile's searches first: they are the user's own (review of 2026-12-13).
    for (const query of ctx.targetQueries) add(query, 'a target search in the profile');
    const imported = ctx.searchQueries
      .filter((row) => row.impressions >= MIN_IMPRESSIONS && !isBrandSearch(row.query, ctx.brands))
      .sort((a, b) => b.impressions - a.impressions || (a.query < b.query ? -1 : a.query > b.query ? 1 : 0));
    for (const row of imported) {
      add(row.query, `${count(row.impressions)} impressions${hasPosition(row.position) ? `, average position ${/** @type {number} */ (row.position).toFixed(1)}` : ''}`);
    }
    if (candidates.length === 0) return [];

    const places = ctx.indexablePages.flatMap((page) => [firstNonEmpty(page.titles), firstH1(page)])
      .filter((text) => text !== null)
      .map((text) => new Set(words(/** @type {string} */ (text))));
    const missing = candidates.filter(({ wanted }) => !places.some((have) => hasAllWords(have, wanted)));
    if (missing.length === 0) return [{ status: 'pass', url: null }];
    const listed = missing.slice(0, SEARCHES_LISTED).map(({ shown }) => shown);
    const more = missing.length > listed.length ? `; and ${missing.length - listed.length} more` : '';
    return [{
      status: 'fail', url: null, selector: 'site',
      evidence: {
        // Text taken from the profile and the import stays in this code-like value, never in the detail sentence,
        // so a report can never turn an address in a search into a link (review of 2026-12-13).
        observed: `${listed.join('; ')}${more}`,
        expected: 'A page whose title or main heading uses the words of each search',
        detail: `${missing.length} ${missing.length === 1 ? 'search' : 'searches'}; the profile's own come first.`,
      },
    }];
  },
};

/** @type {CheckDef} */
const unlinkedMention = {
  ...KEYWORDS,
  id: 'seo.keywords.unlinked_mention',
  title: 'Page mentions a search without linking to its page',
  description:
    `For each page target (${TARGETS}), checks the other indexable crawled pages whose text holds the significant words of that search one after another, in its order, for an internal link to that page. ` +
    `Only the first 2,000 characters of a page's visible text are read. ${COMPARED} ` +
    `At most ${MENTIONS_MAX} pages are looked at. Google's starter guide says links connect people and search engines to other parts of a site, and that anchor text tells them about the page linked to. ` +
    'Information only: a mention does not always call for a link.',
  impact: 1,
  effort: 1,
  scope: 'page',
  requires: ['page_targets'],
  doc_ref: DOCS.SEO_STARTER,
  recommendation:
    'Where the text mentions what another page is about, link the words to that page, with anchor text that says what the reader will find there. ' +
    'The search is only an example of such text: vary the words of the links so each reads naturally in its sentence, never the same exact words on every link.',
  run(ctx) {
    const texts = new Map(ctx.indexablePages.map((page) => [page.url, significantWords(page.text_excerpt)]));
    /** @type {CheckResult[]} */
    const results = [];
    for (const { page: target, target: entry, wanted } of targetedPages(ctx)) {
      for (const page of ctx.indexablePages) {
        if (results.length >= MENTIONS_MAX) return results;
        if (page.url === target.url || !hasPhrase(texts.get(page.url) ?? [], wanted)) continue;
        const linked = page.links.some((link) => link.internal && link.url !== null && (link.url === target.url || ctx.resolve(link.url)?.url === target.url));
        results.push(linked ? { status: 'pass', url: page.url, selector: target.url } : {
          status: 'fail', url: page.url, selector: target.url,
          evidence: {
            observed: { query: clip(entry.query, QUERY_SHOWN), ...targetSource(entry), target_url: target.url, example_anchor: clip(entry.query, QUERY_SHOWN) },
            expected: 'A link to the page meant for this search where the text mentions it',
          },
        });
      }
    }
    return results;
  },
};

/**
 * A page's impressions and position for a search, as text.
 * @param {{impressions: number, position: number|null}} showing
 */
const showingText = (showing) => `${count(showing.impressions)} impressions${hasPosition(showing.position) ? ` (position ${/** @type {number} */ (showing.position).toFixed(1)})` : ''}`;

/**
 * The evidence of `shared_query` as text: the search, this page's figures, then up to `SHARED_OTHERS_LISTED` others.
 * @param {string} query
 * @param {{impressions: number, position: number|null}} own
 * @param {{url: string, impressions: number, position: number|null}[]} others
 */
function sharedText(query, own, others) {
  const listed = others.slice(0, SHARED_OTHERS_LISTED).map((other) => `${clip(other.url, URL_SHOWN)} ${showingText(other)}`);
  const more = others.length > listed.length ? `, and ${others.length - listed.length} more` : '';
  return `“${clip(query, QUERY_SHOWN)}”: this page ${showingText(own)}; also ${listed.join(', ')}${more}`;
}

/** @type {CheckDef} */
const sharedQuery = {
  ...KEYWORDS,
  id: 'seo.keywords.shared_query',
  title: 'Pages that share a search',
  description:
    'Reads the Search Console exports filtered to single pages of this site and finds the searches for which two or more of those pages each had ' +
    `${SHARED_MIN_IMPRESSIONS} or more impressions; searches are compared folded (lower case, no accents, spaces collapsed), and brand searches (the profile's brand names) are left out. ` +
    `Each such page that was crawled and is indexable gets one result per shared search, naming up to ${SHARED_OTHERS_LISTED} of the other pages, pages that were not crawled included; ` +
    `at most ${SHARED_MAX} results. Google's starter guide asks to think about the words people search for to find your content. ` +
    'Information only: two pages showing for one search is common and often fine, for example a category and a product in it.',
  impact: 1,
  effort: 2,
  scope: 'page',
  requires: ['page_queries'],
  doc_ref: DOCS.SEO_STARTER,
  recommendation:
    'Look at the pages together. When they serve different needs, such as a category and a product in it, leave them as they are. ' +
    'When they are about the same thing, make one of them clearly the page for that search: merge them, or link from the other page to it with the words people use. ' +
    'Never noindex or delete a page because of this alone.',
  run(ctx) {
    /** @typedef {{url: string, impressions: number, position: number|null}} Showing */
    /** @type {Map<string, {query: string, pages: Map<string, Showing>}>} */
    const bySearch = new Map();
    for (const { url, queries } of ctx.pageQueries) {
      // Two exports that lead to one crawled page (through a redirect) are one page.
      const address = ctx.resolve(url)?.url ?? url;
      for (const row of queries) {
        const key = searchKey(row.query);
        if (row.impressions < SHARED_MIN_IMPRESSIONS || key === '' || isBrandSearch(row.query, ctx.brands)) continue;
        const search = bySearch.get(key) ?? { query: row.query, pages: new Map() };
        bySearch.set(key, search);
        const seen = search.pages.get(address);
        if (!seen || row.impressions > seen.impressions) search.pages.set(address, { url: address, impressions: row.impressions, position: row.position });
      }
    }
    const shared = [...bySearch.entries()]
      .filter(([, search]) => search.pages.size >= 2)
      .map(([key, search]) => ({ key, query: search.query, pages: [...search.pages.values()].sort((a, b) => b.impressions - a.impressions || (a.url < b.url ? -1 : a.url > b.url ? 1 : 0)) }))
      .map((search) => ({ ...search, total: search.pages.reduce((sum, showing) => sum + showing.impressions, 0) }))
      .sort((a, b) => b.total - a.total || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

    /** @param {string} url */
    const indexable = (url) => {
      const page = ctx.resolve(url);
      return page !== undefined && page.indexability.indexable ? page : undefined;
    };
    /** @type {CheckResult[]} */
    const results = [];
    /** Pages that already have a result. */
    const counted = new Set();
    for (const search of shared) {
      for (const showing of search.pages) {
        const page = indexable(showing.url);
        if (page === undefined) continue;
        if (results.length >= SHARED_MAX) return results;
        counted.add(page.url);
        results.push({
          status: 'fail', url: page.url, selector: clip(search.key, QUERY_SHOWN),
          evidence: {
            // The search and the other pages' addresses are text from the imports: they stay in this code-like value,
            // never in a detail sentence a report could turn into links (review of 2026-12-13).
            observed: sharedText(search.query, showing, search.pages.filter((other) => other !== showing)),
            expected: 'When the pages are about the same thing, one page that is clearly the one for this search',
          },
        });
      }
    }
    for (const { url } of ctx.pageQueries) {
      const page = indexable(url);
      if (page === undefined || counted.has(page.url)) continue;
      if (results.length >= SHARED_MAX) break;
      counted.add(page.url);
      results.push({ status: 'pass', url: page.url });
    }
    return results;
  },
};

/** @type {CheckDef} */
const researchedWithoutPage = {
  ...KEYWORDS,
  id: 'seo.keywords.researched_without_page',
  title: 'Researched keywords no crawled page names in its title or main heading',
  description:
    'Reads the imported Keyword Research export of Bing Webmaster Tools and lists the keywords no indexable crawled page uses in its first title or first <h1>, ' +
    'brand searches (the profile\'s brand names) left out. A page uses a keyword when it holds every significant word of it as a whole word. ' +
    `${COMPARED} One finding for the site lists up to ${RESEARCHED_LISTED} as text, most impressions first, with Bing's own estimate of its impressions on Bing and its trend. ` +
    'These are keywords Bing relates to the search the user made, so many may not be about the site; they are never compared with Search Console. ' +
    'Google\'s starter guide asks to think about the words people search for to find your content. Information only.',
  impact: 1,
  effort: 3,
  scope: 'site',
  requires: ['keyword_research'],
  doc_ref: DOCS.SEO_STARTER,
  recommendation:
    'Pick the keywords that are about what the site offers, decide which page answers each and say so in that page\'s title and main heading, or write a page about it; ' +
    'leave out the keywords that are not about the site, and never make pages only to hold the words.',
  run(ctx) {
    const candidates = ctx.keywordResearch
      .filter((row) => !isBrandSearch(row.keyword, ctx.brands))
      .map((row) => ({ row, wanted: significantWords(row.keyword) }))
      .filter(({ wanted }) => wanted.length > 0);
    if (candidates.length === 0) return [];
    const places = ctx.indexablePages.flatMap((page) => [firstNonEmpty(page.titles), firstH1(page)])
      .filter((text) => text !== null)
      .map((text) => new Set(words(/** @type {string} */ (text))));
    const missing = candidates
      .filter(({ wanted }) => !places.some((have) => hasAllWords(have, wanted)))
      .sort((a, b) => b.row.impressions - a.row.impressions || (a.row.keyword < b.row.keyword ? -1 : a.row.keyword > b.row.keyword ? 1 : 0));
    if (missing.length === 0) return [{ status: 'pass', url: null }];
    const listed = missing.slice(0, RESEARCHED_LISTED).map(({ row }) => {
      const direction = trendDirection(row.trend);
      return `“${clip(row.keyword, QUERY_SHOWN)}” (Bing: ${count(row.impressions)} impressions${direction === null ? '' : `, ${direction}`})`;
    });
    const more = missing.length > listed.length ? `; and ${missing.length - listed.length} more` : '';
    return [{
      status: 'fail', url: null, selector: 'site',
      evidence: {
        // The keywords come from a file the user downloaded: they stay in this code-like value, never in the detail.
        observed: `${listed.join('; ')}${more}`,
        expected: 'A page whose title or main heading uses the words of each keyword that is about the site',
        detail: 'These are Bing\'s own estimates of impressions on Bing, for related keywords of which many may not be about the site; they are never compared with Search Console.',
      },
    }];
  },
};

export const keywordChecks = [notInTitle, notInH1, notInDescription, searchWithoutPage, unlinkedMention, sharedQuery, researchedWithoutPage];
