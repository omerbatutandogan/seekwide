// The stored form of an AI report import (`.seekwide/imports/<source>.json`)
// and the check every reader applies to it: a `.seekwide/` folder can arrive
// with a repository, so a file of any other form is refused as damaged. The
// problem names the field, never its value.

/** @import { AiSource, AiTables } from './ai-data.js' */

import { AI_SOURCES } from './ai-data.js';
import { TABLE_LIMITS } from './csv.js';
import { hasCounts, hasKeys, headProblem, isCount, isDate, isFilterList, isRange, isUrl } from './record.js';

export const AI_IMPORT_SCHEMA_VERSION = 1;

/**
 * @typedef {AiTables & {
 *   schema_version: 1, source: AiSource, imported_at: string,
 *   file: {path: string, format: 'csv'|'zip'|'xlsx', bytes: number, sha256: string},
 *   period: {start: string, end: string, from: 'file'|'user'}|null,
 * }} AiImport
 *   One imported AI report. `period` is the first and last day of its table of dates (`file`), or the dates the user
 *   said the export covers (`user`, Bing's table of pages, which has no dates), or null.
 */

const FORM = {
  sources: AI_SOURCES, what: 'an AI report', version: AI_IMPORT_SCHEMA_VERSION,
  keys: ['schema_version', 'source', 'imported_at', 'file', 'period', 'dates', 'pages', 'filters', 'totals', 'counts'],
};
/** What the reports count: Google's shows impressions, Bing's citations. */
const GOOGLE = 'google_search_console_ai';
const BING_OVERVIEW = 'bing_ai_performance';
const BING_PAGES = 'bing_ai_pages';

/** @param {any[]} rows @param {string} key @returns {number} */
const sum = (rows, key) => rows.reduce((total, row) => total + row[key], 0);

/**
 * @param {any[]} rows
 * @param {AiSource} source
 * @returns {string|null}
 */
function datesProblem(rows, source) {
  if (!Array.isArray(rows) || rows.length > TABLE_LIMITS.maxRows || (rows.length === 0) !== (source === BING_PAGES)) return 'dates is not a list of days';
  const counts = source === GOOGLE ? ['impressions'] : ['citations', 'cited_pages'];
  let previous = '';
  for (const row of rows) {
    if (!hasKeys(row, ['date', ...counts]) || !isDate(row.date) || row.date <= previous || !counts.every((key) => isCount(row[key]))) return 'dates has a row that is not valid, unique and in order';
    if (source !== GOOGLE && row.cited_pages > row.citations) return 'dates has more cited pages than citations';
    previous = row.date;
  }
  return null;
}

/**
 * The period of a report with a table of dates is that of the table; of Bing's table of pages, what the user said.
 * @param {any} period
 * @param {any[]} dates
 * @returns {string|null}
 */
function periodProblem(period, dates) {
  const hasPeriodKeys = hasKeys(period, ['start', 'end', 'from']);
  if (dates.length > 0) {
    return hasPeriodKeys && period.from === 'file' && period.start === dates[0].date && period.end === dates[dates.length - 1].date ? null : 'period does not match the dates';
  }
  return period === null || (hasPeriodKeys && period.from === 'user' && isRange(period)) ? null : 'period is not a valid range of dates';
}

/**
 * @param {any[]} rows
 * @param {AiSource} source
 * @returns {string|null}
 */
function pagesProblem(rows, source) {
  if (!Array.isArray(rows) || rows.length > TABLE_LIMITS.maxRows || (source === BING_OVERVIEW && rows.length > 0) || (source === BING_PAGES && rows.length === 0)) return 'pages is not a list of pages';
  const metric = source === GOOGLE ? 'impressions' : 'citations';
  let last = null;
  for (const page of rows) {
    if (!hasKeys(page, ['url', metric]) || !isCount(page[metric]) || !isUrl(page.url)) {
      return `pages has a row whose address is not a normalized http(s) URL or whose ${metric} are not a count`;
    }
    if (last !== null && (page[metric] > last[metric] || (page[metric] === last[metric] && page.url <= last.url))) return 'pages are not in order or name an address twice';
    last = page;
  }
  return null;
}

/**
 * The totals the import writes for its rows.
 * @param {Record<string, any>} data
 * @returns {Record<string, number>}
 */
function totalsOf({ source, dates, pages }) {
  const cited = (/** @type {any[]} */ rows) => rows.filter((row) => row.citations > 0).length;
  if (source === GOOGLE) return { impressions: sum(dates, 'impressions') };
  if (source === BING_PAGES) return { citations: sum(pages, 'citations'), pages_cited: cited(pages) };
  return { citations: sum(dates, 'citations'), peak_cited_pages: Math.max(...dates.map((/** @type {any} */ row) => row.cited_pages)), days_cited: cited(dates) };
}

/**
 * @param {unknown} value
 * @param {AiSource} source
 * @returns {string|null}
 */
export function aiImportProblem(value, source) {
  const head = headProblem(value, source, FORM);
  if (head !== null) return head;
  const data = /** @type {Record<string, any>} */ (value);
  const rows = datesProblem(data.dates, source) ?? periodProblem(data.period, data.dates) ?? pagesProblem(data.pages, source);
  if (rows !== null) return rows;
  // Bing's exports state no filters.
  if (!isFilterList(data.filters, source === GOOGLE ? 20 : 0)) return 'filters is not a list of short texts';
  const totals = Object.entries(totalsOf(data));
  if (!hasKeys(data.totals, totals.map(([key]) => key)) || !totals.every(([key, total]) => data.totals[key] === total)) return `totals do not match the ${source === BING_PAGES ? 'pages' : 'dates'}`;
  return hasCounts(data.counts, ['tables', 'other_tables', 'skipped_pages']) ? null : 'counts does not hold valid numbers';
}
