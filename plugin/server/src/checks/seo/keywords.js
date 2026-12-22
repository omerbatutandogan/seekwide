// Whether pages use the words people search for, where it matters (rule set
// 0.3.6; since 0.3.7 unlinked_mention reads whole pages and shows the sentence).
// Information only: weight 0, never scored. The searches come from the
// site profile (page_targets, target_queries), from the stored Search Console
// imports (site-wide, and filtered to single pages) and from a Bing Keyword
// Research import; how words are compared is in util/search-words.js. Pure.

/** @import { CheckDef, CheckResult, PageRecord, PageTarget } from '../../types.js' */

import { LIMITS } from '../../config.js';
import { trendDirection } from '../../imports/keywords-data.js';
import { firstNonEmpty } from '../page-helpers.js';
import { findPhrase, hasAllWords, isBrandSearch, searchKey, significantWords, words } from '../../util/search-words.js';
import { clip, collapseWhitespace } from '../../util/strings.js';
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
/** Characters of the text around a mention that `unlinked_mention` shows, about; a longer search is shown whole, up to `SENTENCE_MAX`. */
export const SENTENCE_CHARS = 160;
/** Characters of the sentence of `unlinked_mention`, at most, the marks of a cut included. */
const SENTENCE_MAX = 300;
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

/**
 * The text a mention is looked for in: the page's own content as the crawl keeps it (`body_text`), or the first 2,000
 * characters of all its visible text (`text_excerpt`) for a page crawled before rule set 0.3.7, menus and footer included.
 * @param {PageRecord} page
 */
const pageText = (page) => page.body_text ?? page.text_excerpt;

/** Said in the evidence of a finding read from `text_excerpt`; the report and /seekwide:plan look for `excerpt_only`. */
export const EXCERPT_LIMIT = 'This page was crawled before rule set 0.3.7, so only the first 2,000 characters of its text were read; crawl again for complete suggestions.';

/**
 * The primary subtag of a page's `<html lang>`, lower case ("tr" for "tr-TR"), or null when it gives none.
 * @param {PageRecord} page
 */
const language = (page) => (page.html_lang ?? '').trim().split(/[-_]/)[0].toLowerCase() || null;

/**
 * Whether a link from `page` to `target` can be suggested: their languages are the same, or one of them is unknown.
 * @param {PageRecord} page @param {PageRecord} target
 */
const sameLanguage = (page, target) => {
  const a = language(page);
  const b = language(target);
  return a === null || b === null || a === b;
};

const SENTENCE_END = /[.!?…]/u;
const SPACE = /\s/u;
/** A mention whose words stand farther apart than this is shown as its start and its end. */
export const LONG_MENTION = 280;
/** Characters of each end of a long mention shown, about. */
const MENTION_END_SHOWN = 120;

/**
 * Up to about `chars` characters of `text` from `from` on, cut between words, never before `atLeast`.
 * @param {string} text @param {number} from @param {number} chars @param {number} atLeast
 */
function headOf(text, from, chars, atLeast) {
  let end = Math.max(atLeast, from + chars);
  if (end >= text.length) return text.length;
  if (!SPACE.test(text[end])) {
    const space = text.slice(atLeast, end).search(/\s\S*$/u);
    end = space === -1 ? atLeast : atLeast + space;
  }
  return end;
}

/**
 * Where about `chars` characters of `text` up to `to` start, cut between words, never after `atMost`.
 * @param {string} text @param {number} to @param {number} chars @param {number} atMost
 */
function tailOf(text, to, chars, atMost) {
  let start = Math.min(atMost, to - chars);
  if (start <= 0) return 0;
  if (!SPACE.test(text[start - 1])) {
    const space = text.slice(start, atMost).search(SPACE);
    start = space === -1 ? atMost : start + space + 1;
  }
  return start;
}

/**
 * The sentence of `text` that holds `range`, or about `SENTENCE_CHARS` characters of it around the range, cut between
 * words, with "…" where it was cut. A sentence ends at ".", "!", "?" or "…" followed by a space or the end of the text;
 * block elements of the page are only spaces in the text, so a heading can run into the sentence after it. A mention
 * longer than `LONG_MENTION` characters is shown as its start and its end joined by " … ", so its last word is never cut.
 * @param {string} text  Visible text, whitespace already collapsed.
 * @param {{start: number, end: number, firstEnd: number, lastStart: number}} range  As `findPhrase` gives it.
 */
export function sentenceAround(text, range) {
  let from = 0;
  for (let i = range.start - 2; i >= 0; i -= 1) {
    if (SENTENCE_END.test(text[i]) && SPACE.test(text[i + 1])) {
      from = i + 2;
      break;
    }
  }
  let to = text.length;
  for (let i = range.end; i < text.length; i += 1) {
    if (SENTENCE_END.test(text[i]) && (i + 1 === text.length || SPACE.test(text[i + 1]))) {
      to = i + 1;
      break;
    }
  }
  /** @param {number} start @param {string} shown @param {number} end */
  const marked = (start, shown, end) => clip(`${start > from ? '… ' : ''}${collapseWhitespace(shown)}${end < to ? ' …' : ''}`, SENTENCE_MAX);
  if (range.end - range.start > LONG_MENTION) {
    const headEnd = headOf(text, range.start, MENTION_END_SHOWN, range.firstEnd);
    const tailStart = tailOf(text, range.end, MENTION_END_SHOWN, range.lastStart);
    return marked(range.start, `${text.slice(range.start, headEnd)} … ${text.slice(tailStart, range.end)}`, range.end);
  }
  let start = from;
  let end = to;
  if (end - start > SENTENCE_CHARS) {
    // Share what is left after the words between both sides; a side that has less gives the rest to the other.
    const room = Math.max(0, SENTENCE_CHARS - (range.end - range.start));
    const before = Math.min(range.start - from, Math.max(Math.ceil(room / 2), room - (to - range.end)));
    const after = Math.min(to - range.end, room - before);
    start = tailOf(text, range.start, before, range.start);
    end = headOf(text, range.end, after, range.end);
    start = Math.max(start, from);
    end = Math.min(end, to);
  }
  return marked(start, text.slice(start, end), end);
}

/**
 * Which failing pages each target keeps when there are more than `MENTIONS_MAX` in all: the targets take one in turn,
 * in their order, so a target with many mentions never leaves another without its own.
 * @param {number[]} counts  The failing pages of each target.
 * @returns {number[]}  How many of each are kept.
 */
export function shareFails(counts) {
  const kept = counts.map(() => 0);
  let left = MENTIONS_MAX;
  for (let round = 0; left > 0; round += 1) {
    let took = false;
    for (let i = 0; i < counts.length && left > 0; i += 1) {
      if (round < counts[i]) {
        kept[i] += 1;
        left -= 1;
        took = true;
      }
    }
    if (!took) break;
  }
  return kept;
}

/**
 * The positions of each significant word of a page's text, so that a search is looked for only where its first word stands.
 * @param {string} text
 */
function wordIndex(text) {
  const list = significantWords(text);
  /** @type {Map<string, number[]>} */
  const at = new Map();
  list.forEach((word, i) => {
    const positions = at.get(word);
    if (positions === undefined) at.set(word, [i]);
    else positions.push(i);
  });
  return { list, at };
}

/**
 * Whether the wanted words stand one after another in an indexed text, as `hasPhrase` says.
 * @param {ReturnType<typeof wordIndex>} index @param {string[]} wanted
 */
const mentions = (index, wanted) => (index.at.get(wanted[0]) ?? []).some((first) => wanted.every((word, i) => index.list[first + i] === word));

/** @type {CheckDef} */
const unlinkedMention = {
  ...KEYWORDS,
  id: 'seo.keywords.unlinked_mention',
  title: 'Page mentions a search without linking to its page',
  description:
    `For each page target (${TARGETS}), checks the other indexable crawled pages in the same language whose own content holds the significant words of that search one after another, in its order, for an internal link to that page. ` +
    `A page's own content is the text of its <main>, or else its visible text outside navigation, its header and footer and complementary blocks, up to ${count(LIMITS.bodyTextChars)} characters ` +
    '(a page crawled before rule set 0.3.7 is read on the first 2,000 characters of all its visible text, and its findings say so). ' +
    'Pages in another language (the first part of <html lang>, such as tr or en) are never told to link to each other; a page without lang is compared with all. ' +
    `Any internal link from the page to that page counts, one in a menu or footer too. ${COMPARED} ` +
    `At most ${MENTIONS_MAX} findings, the targets taking one in turn; each shows the sentence where the search's words stand, or about ${SENTENCE_CHARS} characters of it around them. ` +
    'Google\'s starter guide says links connect people and search engines to other parts of a site, and that anchor text tells them about the page linked to. ' +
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
    const indexes = new Map(ctx.indexablePages.map((page) => [page.url, wordIndex(pageText(page))]));
    const targets = targetedPages(ctx).map(({ page: target, target: entry, wanted }) => {
      /** @type {{page: PageRecord, linked: boolean}[]} */
      const found = [];
      for (const page of ctx.indexablePages) {
        if (page.url === target.url || !sameLanguage(page, target)) continue;
        const index = indexes.get(page.url);
        if (index === undefined || !mentions(index, wanted)) continue;
        const linked = page.links.some((link) => link.internal && link.url !== null && (link.url === target.url || ctx.resolve(link.url)?.url === target.url));
        found.push({ page, linked });
      }
      return { target, entry, wanted, found };
    });
    // Only failing pages count toward the limit, shared between the targets; a page that links passes whatever it is.
    const kept = shareFails(targets.map(({ found }) => found.filter(({ linked }) => !linked).length));
    /** @type {CheckResult[]} */
    const results = [];
    targets.forEach(({ target, entry, wanted, found }, i) => {
      let fails = 0;
      for (const { page, linked } of found) {
        if (linked) {
          results.push({ status: 'pass', url: page.url, selector: target.url });
          continue;
        }
        fails += 1;
        if (fails > kept[i]) continue;
        const text = pageText(page);
        const range = findPhrase(text, wanted);
        const excerptOnly = page.body_text === undefined;
        results.push({
          status: 'fail', url: page.url, selector: target.url,
          evidence: {
            observed: {
              query: clip(entry.query, QUERY_SHOWN), ...targetSource(entry), target_url: target.url, example_anchor: clip(entry.query, QUERY_SHOWN),
              // Text of the audited page: clipped and without hidden characters; the reports show it only as code.
              sentence: range === null ? null : sentenceAround(text, range),
              ...(excerptOnly ? { excerpt_only: true } : {}),
            },
            expected: 'A link to the page meant for this search where the text mentions it',
            ...(excerptOnly ? { limit: EXCERPT_LIMIT } : {}),
          },
        });
      }
    });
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
