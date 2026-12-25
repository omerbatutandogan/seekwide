// The stored form of a Keyword Research import
// (`.seekwide/imports/bing_keyword_research.json`) and the check every reader
// applies to it: a `.seekwide/` folder can arrive with a repository, so a file
// of any other form is refused as damaged. The problem names the field, never
// its value.

/** @import { KeywordSource, KeywordTables } from './keywords-data.js' */

import { fold } from './columns.js';
import { KEYWORD_SOURCES, MAX_KEYWORDS, MAX_TREND, compareKeywords } from './keywords-data.js';
import { hasCounts, hasKeys, headProblem, isCount, isFilledList, isFilledText, isPeriod } from './record.js';
import { QUERY_CHARS, queryText } from './search-data.js';

export const KEYWORD_IMPORT_SCHEMA_VERSION = 1;

/**
 * @typedef {KeywordTables & {
 *   schema_version: 1, source: KeywordSource, imported_at: string,
 *   file: {path: string, format: 'csv'|'zip'|'xlsx', bytes: number, sha256: string},
 *   period: {start: string, end: string}|null,
 * }} KeywordImport
 *   One Keyword Research export. `period` is the dates the user said it covers: the file records none.
 */

const FORM = {
  sources: KEYWORD_SOURCES, what: 'a keyword research export', version: KEYWORD_IMPORT_SCHEMA_VERSION, isPath: isFilledText,
  keys: ['schema_version', 'source', 'imported_at', 'file', 'period', 'keywords', 'counts'],
};

/**
 * The first problem of a stored Keyword Research import, as "<field> <what is wrong>", or null when it has the form
 * the plugin writes: exact keys, each keyword in the text form `queryText` writes and none twice once folded, in
 * the import's order, at most `MAX_KEYWORDS` of them, each trend at most `MAX_TREND` whole numbers.
 * @param {unknown} value
 * @param {KeywordSource} source  The source the file name says it holds.
 * @returns {string|null}
 */
export function keywordImportProblem(value, source) {
  const head = headProblem(value, source, FORM);
  if (head !== null) return head;
  const data = /** @type {Record<string, any>} */ (value);
  if (!isPeriod(data.period)) return 'period is not valid';
  if (!isFilledList(data.keywords, MAX_KEYWORDS)) return 'keywords is not a list';
  /** @type {Set<string>} */
  const seen = new Set();
  for (let i = 0; i < data.keywords.length; i += 1) {
    const row = data.keywords[i];
    if (!hasKeys(row, ['keyword', 'impressions', 'trend']) || !isCount(row.impressions)) return 'keywords has an entry that is not valid';
    if (!Array.isArray(row.trend) || row.trend.length > MAX_TREND || !row.trend.every(isCount)) return 'keywords has a trend that is not a short list of whole numbers';
    if (!isFilledText(row.keyword, QUERY_CHARS) || queryText(row.keyword) !== row.keyword) return 'keywords has a keyword that is not a short line of text';
    const key = fold(row.keyword);
    if (seen.has(key)) return 'keywords names a keyword twice';
    seen.add(key);
    if (i > 0 && compareKeywords(data.keywords[i - 1], row) >= 0) return 'keywords are not in order';
  }
  return hasCounts(data.counts, ['skipped_rows', 'merged_rows', 'beyond_limit']) ? null : 'counts does not hold valid numbers';
}
