// The stored form of the Google Trends related searches
// (`.seekwide/imports/google_trends_related.json`): one list per kind, top,
// rising or unknown, each replaced by the next download of its kind. Every
// reader checks it: a `.seekwide/` folder can arrive with a repository, so a
// file of any other form is refused as damaged. The problem names the field,
// never its value.

/** @import { TrendsKind, TrendsSource, TrendsTables } from './trends-data.js' */

import { stripHidden } from '../util/strings.js';
import { fold } from './columns.js';
import { GEO, MAX_TRENDS_ROWS, TRENDS_KINDS, TRENDS_SOURCES, compareTrends } from './trends-data.js';
import { IMPORT_MAX_BYTES } from './read-file.js';
import { QUERY_CHARS, queryText } from './search-data.js';
import { parseDate } from './values.js';

export const TRENDS_IMPORT_SCHEMA_VERSION = 1;

/**
 * @typedef {TrendsTables & {
 *   kind: TrendsKind, imported_at: string,
 *   file: {path: string, format: 'csv'|'zip'|'xlsx', bytes: number, sha256: string},
 *   period: {start: string, end: string}|null, geo: string|null,
 * }} TrendsList
 *   One Related queries download. `file.path` is the file's base name, which holds the kind, the dates and the
 *   region; `period` and `geo` are null when the name does not have Google Trends' form.
 */

/**
 * @typedef {{schema_version: 1, source: TrendsSource, lists: TrendsList[]}} TrendsImport
 *   At most one list of each kind, in the order of `TRENDS_KINDS`.
 */

const TOP_KEYS = ['schema_version', 'source', 'lists'];
const LIST_KEYS = ['kind', 'imported_at', 'file', 'period', 'geo', 'rows', 'counts'];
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
 * The first problem of one stored list, or null.
 * @param {Record<string, any>} list
 * @param {string} where  "lists" with the position, for the message.
 * @returns {string|null}
 */
function listProblem(list, where) {
  if (!isTime(list.imported_at)) return `${where} has an imported_at that is not a date`;
  const file = list.file;
  if (!hasKeys(file, ['path', 'format', 'bytes', 'sha256']) || !isText(file.path, 300) || /[/\\]/.test(file.path) || !['csv', 'zip', 'xlsx'].includes(file.format) || !isCount(file.bytes) || file.bytes > IMPORT_MAX_BYTES || !SHA256.test(String(file.sha256))) {
    return `${where} has a file that is not a valid description of the imported file`;
  }
  const period = list.period;
  if (!(period === null || (hasKeys(period, ['start', 'end']) && parseDate(period.start) === period.start && parseDate(period.end) === period.end && period.start <= period.end))) return `${where} has a period that is not valid`;
  if (!(list.geo === null || (typeof list.geo === 'string' && GEO.test(list.geo)))) return `${where} has a geo that is not a region code`;
  if (!Array.isArray(list.rows) || list.rows.length === 0 || list.rows.length > MAX_TRENDS_ROWS) return `${where} has rows that are not a list`;
  const order = compareTrends(list.kind);
  /** @type {Set<string>} */
  const seen = new Set();
  for (let i = 0; i < list.rows.length; i += 1) {
    const row = list.rows[i];
    if (!hasKeys(row, ['query', 'interest', 'change']) || !isCount(row.interest) || row.interest > 100) return `${where} has a row that is not valid`;
    if (!(row.change === 'breakout' || Number.isSafeInteger(row.change))) return `${where} has a change that is neither breakout nor a whole percentage`;
    if (!isText(row.query, QUERY_CHARS) || queryText(row.query) !== row.query) return `${where} has a query that is not a short line of text`;
    const key = fold(row.query);
    if (seen.has(key)) return `${where} names a query twice`;
    seen.add(key);
    if (i > 0 && order(list.rows[i - 1], row) >= 0) return `${where} has rows that are not in order`;
  }
  const counts = list.counts;
  if (!hasKeys(counts, ['skipped_rows', 'merged_rows', 'beyond_limit']) || !isCount(counts.skipped_rows) || !isCount(counts.merged_rows) || !isCount(counts.beyond_limit)) {
    return `${where} has counts that do not hold valid numbers`;
  }
  return null;
}

/**
 * The first problem of a stored Google Trends import, as "<field> <what is wrong>", or null when it has the form the
 * plugin writes: exact keys, one to three lists of different kinds in the order of `TRENDS_KINDS`, each with at most
 * `MAX_TRENDS_ROWS` queries in the text form `queryText` writes, none twice once folded, in the order of its kind,
 * an interest from 0 to 100 and a change that is 'breakout' or a whole percentage.
 * @param {unknown} value
 * @returns {string|null}
 */
export function trendsImportProblem(value) {
  if (!hasKeys(value, TOP_KEYS)) return 'the file has fields the plugin does not write, or lacks some';
  const data = /** @type {Record<string, any>} */ (value);
  if (data.schema_version !== TRENDS_IMPORT_SCHEMA_VERSION) return 'schema_version is not one this version reads';
  if (!TRENDS_SOURCES.includes(data.source)) return 'source does not match the file name';
  if (!Array.isArray(data.lists) || data.lists.length === 0 || data.lists.length > TRENDS_KINDS.length) return 'lists is not a list';
  let last = -1;
  for (let i = 0; i < data.lists.length; i += 1) {
    const list = data.lists[i];
    const where = `lists[${i}]`;
    if (!hasKeys(list, LIST_KEYS)) return `${where} has fields the plugin does not write, or lacks some`;
    const index = TRENDS_KINDS.indexOf(list.kind);
    if (index < 0) return `${where} has a kind that is not top, rising or unknown`;
    if (index <= last) return 'lists are not one of each kind in order';
    last = index;
    const problem = listProblem(list, where);
    if (problem !== null) return problem;
  }
  return null;
}
