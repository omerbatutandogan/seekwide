// The stored form of an import of social search terms
// (`.seekwide/imports/social_search_terms.json`) and the check every reader
// applies to it: a `.seekwide/` folder can arrive with a repository, so a file
// of any other form is refused as damaged. The problem names the field, never
// its value.

/** @import { SocialSource, SocialTables } from './social-data.js' */

import { stripHidden } from '../util/strings.js';
import { TABLE_LIMITS } from './csv.js';
import { IMPORT_MAX_BYTES } from './read-file.js';
import { SOCIAL_PLATFORMS, SOCIAL_SOURCES, TERM_CHARS } from './social-data.js';
import { parseDate } from './values.js';

export const SOCIAL_IMPORT_SCHEMA_VERSION = 1;

/**
 * @typedef {SocialTables & {
 *   schema_version: 1, source: SocialSource, imported_at: string,
 *   file: {path: string, format: 'csv'|'zip'|'xlsx', bytes: number, sha256: string},
 *   period: {start: string, end: string}|null,
 * }} SocialImport
 *   One table of search terms on social platforms, entered by the user. `period` is the dates the user said it covers.
 */

const TOP_KEYS = ['schema_version', 'source', 'imported_at', 'file', 'period', 'rows', 'counts'];
const BREAKS = /[\t\n\r\u2028\u2029]/;
const SHA256 = /^[0-9a-f]{64}$/;

/** @param {unknown} value */
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
/** @param {unknown} value */
const isCount = (value) => Number.isSafeInteger(value) && /** @type {number} */ (value) >= 0;
/** @param {unknown} value */
const isShare = (value) => value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100);
/** @param {unknown} value @param {string[]} keys */
const hasKeys = (value, keys) => isObject(value) && Object.keys(/** @type {object} */ (value)).length === keys.length && keys.every((key) => Object.hasOwn(/** @type {object} */ (value), key));
/** @param {unknown} value @param {number} max */
const isText = (value, max) => typeof value === 'string' && value.length > 0 && value.length <= max && stripHidden(value) === value && !BREAKS.test(value) && value.trim() === value;
/** @param {unknown} value */
const isTime = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString() === value;
/** @param {number|null} a @param {number|null} b */
const descending = (a, b) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : b - a);

/**
 * @param {unknown} value
 * @param {SocialSource} source
 * @returns {string|null}
 */
export function socialImportProblem(value, source) {
  if (!SOCIAL_SOURCES.includes(source)) return 'the source is not a table of social search terms';
  if (!hasKeys(value, TOP_KEYS)) return 'the file has fields the plugin does not write, or lacks some';
  const data = /** @type {Record<string, any>} */ (value);
  if (data.schema_version !== SOCIAL_IMPORT_SCHEMA_VERSION) return 'schema_version is not one this version reads';
  if (data.source !== source) return 'source does not match the file name';
  if (!isTime(data.imported_at)) return 'imported_at is not a date';
  const file = data.file;
  if (!hasKeys(file, ['path', 'format', 'bytes', 'sha256']) || !isText(file.path, 300) || !['csv', 'zip', 'xlsx'].includes(file.format) || !isCount(file.bytes) || file.bytes > IMPORT_MAX_BYTES || !SHA256.test(String(file.sha256))) {
    return 'file is not a valid description of the imported file';
  }
  const period = data.period;
  if (!(period === null || (hasKeys(period, ['start', 'end']) && parseDate(period.start) === period.start && parseDate(period.end) === period.end && period.start <= period.end))) return 'period is not valid';
  if (!Array.isArray(data.rows) || data.rows.length === 0 || data.rows.length > TABLE_LIMITS.maxRows) return 'rows is not a list';
  /** @type {Set<string>} */
  const keys = new Set();
  let last = null;
  for (const row of data.rows) {
    if (!hasKeys(row, ['platform', 'term', 'views', 'share']) || !SOCIAL_PLATFORMS.includes(row.platform) || !isText(row.term, TERM_CHARS) || !(row.views === null || isCount(row.views)) || !isShare(row.share)) {
      return 'rows has an entry that is not valid';
    }
    const key = `${row.platform}\n${row.term.toLowerCase()}`;
    if (keys.has(key)) return 'rows names a term twice';
    if (last !== null) {
      const order = SOCIAL_PLATFORMS.indexOf(last.platform) - SOCIAL_PLATFORMS.indexOf(row.platform)
        || descending(last.views, row.views) || descending(last.share, row.share) || (last.term < row.term ? -1 : last.term > row.term ? 1 : 0);
      if (order >= 0) return 'rows are not in order';
    }
    keys.add(key);
    last = row;
  }
  const counts = data.counts;
  if (!hasKeys(counts, ['skipped_rows', 'merged_rows']) || !isCount(counts.skipped_rows) || !isCount(counts.merged_rows)) return 'counts does not hold valid numbers';
  return null;
}
