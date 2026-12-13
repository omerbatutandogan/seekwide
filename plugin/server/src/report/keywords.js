// The report's part on keyword research, from a Keyword Research export of
// Bing Webmaster Tools: the keywords with the most impressions as Bing
// estimates them, whether the site already shows for each in Search Console,
// and whether a crawled page names it in its title or main heading. Bing's
// figures, not measured; they change no check, finding or score.

/** @import { CrawlResult } from '../types.js' */
/** @import { KeywordImport } from '../imports/keywords-record.js' */
/** @import { SearchImport } from '../imports/parse.js' */

import { firstNonEmpty } from '../checks/page-helpers.js';
import { fold } from '../imports/columns.js';
import { KEYWORDS_LISTED, trendDirection } from '../imports/keywords-data.js';
import { hasAllWords, significantWords, words } from '../util/search-words.js';
import { stripHidden } from '../util/strings.js';
import { formatCount } from './search.js';

export const KEYWORDS_SUPPLIED =
  'Bing\'s own estimates of impressions on Bing, from a Keyword Research export the user downloaded. Seekwide did not measure them, and they are not Google\'s figures. ' +
  'The file records no country, no language, no dates and not the keyword that was searched.';

export const KEYWORDS_NOTE =
  'Bing\'s share of searches is small in many countries, so compare these keywords with each other, not with Google\'s search volume. ' +
  'Trend compares the mean of the last three values Bing gives with the mean of the first three: Rising or Falling when it moved by 20% or more, Flat when it moved less, and — when Bing gives fewer than six values. ' +
  'These are keywords Bing relates to the search, often not about the site; only the information check seo.keywords.researched_without_page reads them, and they change no score.';

export const KEYWORDS_GOOGLE_UNREADABLE = 'The site-wide Search Console import could not be read: import the export again.';
export const KEYWORDS_GOOGLE_OTHER_SITE = 'The site-wide Search Console import lists no page of this site, so it was not compared.';

const DIRECTIONS = { rising: 'Rising', falling: 'Falling', flat: 'Flat' };

/**
 * @typedef {Object} KeywordsView
 * @property {string} supplied
 * @property {string} file
 * @property {string} imported
 * @property {string} period
 * @property {{label: string, value: string}[]} figures
 * @property {{keyword: string, impressions: string, trend: string, searchConsole: string, onPage: string}[]} rows
 * @property {string[]} notes
 */

/**
 * The first title and the first main heading of each indexable page of a crawl, as the keyword checks read them.
 * @param {CrawlResult} crawl
 * @returns {string[]}
 */
export function pagePlaces(crawl) {
  return crawl.pages
    .filter((page) => page.indexability.indexable)
    .flatMap((page) => [firstNonEmpty(page.titles), firstNonEmpty(page.headings.filter((heading) => heading.level === 1).map((heading) => heading.text))])
    .filter((text) => text !== null);
}

/**
 * The part on keyword research, or null without an import. Pure.
 * @param {{data: KeywordImport, google: SearchImport|null, googleNote?: string|null, places: string[]|null}|null} entry
 *   `google`: the site-wide Search Console import of the audited site, when there is one; `googleNote`: why it is
 *   left out, when it could not be read or is another site's; `places`: `pagePlaces` of the crawl behind the run,
 *   null when it is no longer stored.
 * @returns {KeywordsView|null}
 */
export function viewKeywords(entry) {
  if (entry === null) return null;
  const { data, google, places } = entry;
  // An import without queries (written before they were kept, or of an export without a table of queries) cannot say.
  const searched = google === null || google.queries.length === 0 ? null : new Set(google.queries.map((row) => fold(row.query)));
  const pages = places === null ? null : places.map((text) => new Set(words(text)));
  const rows = data.keywords.slice(0, KEYWORDS_LISTED).map((row) => {
    const wanted = significantWords(row.keyword);
    const direction = trendDirection(row.trend);
    return {
      // The stored import has no hidden characters; removed again so the HTML report never carries one.
      keyword: stripHidden(row.keyword),
      impressions: formatCount(row.impressions),
      trend: direction === null ? '—' : DIRECTIONS[direction],
      searchConsole: searched === null ? '—' : searched.has(fold(row.keyword)) ? 'Yes' : 'No',
      onPage: pages === null || wanted.length === 0 ? '—' : pages.some((have) => hasAllWords(have, wanted)) ? 'Yes' : 'No',
    };
  });
  /** @type {string[]} */
  const notes = [];
  if (data.keywords.length > rows.length) notes.push(`The ${rows.length} keywords with the most impressions of ${formatCount(data.keywords.length)} are listed.`);
  notes.push(google === null
    ? `${entry.googleNote ?? 'No site-wide Search Console export is imported.'} So whether Google showed the site for these keywords is not known (—).`
    : searched === null
      ? 'The site-wide Search Console import has no searches (it was imported before searches were kept, or the export had no table of queries), so whether Google showed the site for these keywords is not known (—). Import the export again to compare them.'
      : 'In Search Console: the site-wide Search Console export lists the same search, compared without letter case or accents. Search Console leaves out rare searches.');
  notes.push(places === null
    ? 'The crawl behind this audit is no longer stored, so the pages were not compared (—). Audit the site again to compare them.'
    : 'A crawled page uses it when an indexable page of this audit holds every significant word of the keyword in its first title or first main heading, as the keyword checks compare words; — for a keyword of only short or common words.');
  if (data.counts.merged_rows > 0) notes.push(`${formatCount(data.counts.merged_rows)} row${data.counts.merged_rows === 1 ? '' : 's'} of the export repeated a keyword; the first of each was kept.`);
  return {
    supplied: KEYWORDS_SUPPLIED,
    file: data.file.path,
    imported: data.imported_at.slice(0, 10),
    period: data.period === null ? 'Not stated' : `${data.period.start} to ${data.period.end}, as stated when the file was imported`,
    figures: [{ label: 'Keywords', value: formatCount(data.keywords.length) }],
    rows,
    notes: [...notes, KEYWORDS_NOTE],
  };
}
