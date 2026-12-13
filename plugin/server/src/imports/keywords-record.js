// The stored form of a Keyword Research import
// (`.seekwide/imports/bing_keyword_research.json`) and the check every reader
// applies to it: a `.seekwide/` folder can arrive with a repository, so a file
// of any other form is refused as damaged. The problem names the field, never
// its value.

/** @import { KeywordSource, KeywordTables } from './keywords-data.js' */

import { stripHidden } from '../util/strings.js';
import { fold } from './columns.js';
import { KEYWORD_SOURCES, MAX_KEYWORDS, MAX_TREND, compareKeywords } from './keywords-data.js';
import { IMPORT_MAX_BYTES } from './read-file.js';
import { QUERY_CHARS, queryText } from './search-data.js';
import { parseDate } from './values.js';

export const KEYWORD_IMPORT_SCHEMA_VERSION = 1;

/**
 * @typedef {KeywordTables & {
 *   schema_version: 1, source: KeywordSource, imported_at: string,
 *   file: {path: string, format: 'csv'|'zip'|'xlsx', bytes: number, sha256: string},
 *   period: {start: string, end: string}|null,
 * }} KeywordImport
 *   One Keyword Research export. `period` is the dates the user said it covers: the file records none.
 */

const TOP_KEYS = ['schema_version', 'source', 'imported_at', 'file', 'period', 'keywords', 'counts'];
const BREAKS = /[\t\n\r\u2028\u2029]/;
const SHA256 = /^[0-9a-f]{64}$/;

/** @param {unknown} value */
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
/** @param {unknown} value */
const isCount = (value) => Number.isSafeInteger(value) && /** @type {number} */ (value) >= 0;
/** @param {unknown} value @param {string[]} keys */
const hasKeys = (value, keys) => isObject(value) && Object.keys(/** @type {object} */ (value)).length === keys.length && keys.every((key) => Object.hasOwn(/** @type {object} */ (value), key));
/** @param {unknown} value @param {number} max */
const isText = (value, max) => typeof value === 'string' && value.length > 0 && value.length <= max && stripHidden(value) === value && !BREAKS.test(value);
/** @param {unknown} value */
const isTime = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString() === value;

/**
 * The first problem of a stored Keyword Research import, as "<field> <what is wrong>", or null when it has the form
 * the plugin writes: exact keys, each keyword in the text form `queryText` writes and none twice once folded, in
 * the import's order, at most `MAX_KEYWORDS` of them, each trend at most `MAX_TREND` whole numbers.
 * @param {unknown} value
 * @param {KeywordSource} source  The source the file name says it holds.
 * @returns {string|null}
 */
export function keywordImportProblem(value, source) {
  if (!KEYWORD_SOURCES.includes(source)) return 'the source is not a keyword research export';
  if (!hasKeys(value, TOP_KEYS)) return 'the file has fields the plugin does not write, or lacks some';
  const data = /** @type {Record<string, any>} */ (value);
  if (data.schema_version !== KEYWORD_IMPORT_SCHEMA_VERSION) return 'schema_version is not one this version reads';
  if (data.source !== source) return 'source does not match the file name';
  if (!isTime(data.imported_at)) return 'imported_at is not a date';
  const file = data.file;
  if (!hasKeys(file, ['path', 'format', 'bytes', 'sha256']) || !isText(file.path, 300) || !['csv', 'zip', 'xlsx'].includes(file.format) || !isCount(file.bytes) || file.bytes > IMPORT_MAX_BYTES || !SHA256.test(String(file.sha256))) {
    return 'file is not a valid description of the imported file';
  }
  const period = data.period;
  if (!(period === null || (hasKeys(period, ['start', 'end']) && parseDate(period.start) === period.start && parseDate(period.end) === period.end && period.start <= period.end))) return 'period is not valid';
  if (!Array.isArray(data.keywords) || data.keywords.length === 0 || data.keywords.length > MAX_KEYWORDS) return 'keywords is not a list';
  /** @type {Set<string>} */
  const seen = new Set();
  for (let i = 0; i < data.keywords.length; i += 1) {
    const row = data.keywords[i];
    if (!hasKeys(row, ['keyword', 'impressions', 'trend']) || !isCount(row.impressions)) return 'keywords has an entry that is not valid';
    if (!Array.isArray(row.trend) || row.trend.length > MAX_TREND || !row.trend.every(isCount)) return 'keywords has a trend that is not a short list of whole numbers';
    if (!isText(row.keyword, QUERY_CHARS) || queryText(row.keyword) !== row.keyword) return 'keywords has a keyword that is not a short line of text';
    const key = fold(row.keyword);
    if (seen.has(key)) return 'keywords names a keyword twice';
    seen.add(key);
    if (i > 0 && compareKeywords(data.keywords[i - 1], row) >= 0) return 'keywords are not in order';
  }
  const counts = data.counts;
  if (!hasKeys(counts, ['skipped_rows', 'merged_rows', 'beyond_limit']) || !isCount(counts.skipped_rows) || !isCount(counts.merged_rows) || !isCount(counts.beyond_limit)) {
    return 'counts does not hold valid numbers';
  }
  return null;
}
