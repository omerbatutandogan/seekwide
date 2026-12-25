// The stored form of an import of social search terms
// (`.seekwide/imports/social_search_terms.json`) and the check every reader
// applies to it: a `.seekwide/` folder can arrive with a repository, so a file
// of any other form is refused as damaged. The problem names the field, never
// its value.

/** @import { SocialSource, SocialTables } from './social-data.js' */

import { TABLE_LIMITS } from './csv.js';
import { hasCounts, hasKeys, headProblem, isCount, isFilledList, isPeriod, isTrimmedText } from './record.js';
import { SOCIAL_PLATFORMS, SOCIAL_SOURCES, TERM_CHARS } from './social-data.js';

export const SOCIAL_IMPORT_SCHEMA_VERSION = 1;

/**
 * @typedef {SocialTables & {
 *   schema_version: 1, source: SocialSource, imported_at: string,
 *   file: {path: string, format: 'csv'|'zip'|'xlsx', bytes: number, sha256: string},
 *   period: {start: string, end: string}|null,
 * }} SocialImport
 *   One table of search terms on social platforms, entered by the user. `period` is the dates the user said it covers.
 */

const FORM = {
  sources: SOCIAL_SOURCES, what: 'a table of social search terms', version: SOCIAL_IMPORT_SCHEMA_VERSION, isPath: isTrimmedText,
  keys: ['schema_version', 'source', 'imported_at', 'file', 'period', 'rows', 'counts'],
};

/** @param {unknown} value */
const isShare = (value) => value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100);
/** @param {number|null} a @param {number|null} b */
const descending = (a, b) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : b - a);
/** The order the import writes: by platform, then the most views, the largest share and the term. @param {Record<string, any>} a @param {Record<string, any>} b */
const compareTerms = (a, b) => SOCIAL_PLATFORMS.indexOf(a.platform) - SOCIAL_PLATFORMS.indexOf(b.platform)
  || descending(a.views, b.views) || descending(a.share, b.share) || (a.term < b.term ? -1 : a.term > b.term ? 1 : 0);

/**
 * @param {unknown} value
 * @param {SocialSource} source
 * @returns {string|null}
 */
export function socialImportProblem(value, source) {
  const head = headProblem(value, source, FORM);
  if (head !== null) return head;
  const data = /** @type {Record<string, any>} */ (value);
  if (!isPeriod(data.period)) return 'period is not valid';
  if (!isFilledList(data.rows, TABLE_LIMITS.maxRows)) return 'rows is not a list';
  /** @type {Set<string>} */
  const keys = new Set();
  let last = null;
  for (const row of data.rows) {
    if (!hasKeys(row, ['platform', 'term', 'views', 'share']) || !SOCIAL_PLATFORMS.includes(row.platform) || !isTrimmedText(row.term, TERM_CHARS) || !(row.views === null || isCount(row.views)) || !isShare(row.share)) {
      return 'rows has an entry that is not valid';
    }
    const key = `${row.platform}\n${row.term.toLowerCase()}`;
    if (keys.has(key)) return 'rows names a term twice';
    if (last !== null && compareTerms(last, row) >= 0) return 'rows are not in order';
    keys.add(key);
    last = row;
  }
  return hasCounts(data.counts, ['skipped_rows', 'merged_rows']) ? null : 'counts does not hold valid numbers';
}
