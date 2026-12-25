// The stored form of a YouTube Studio import (`.seekwide/imports/<source>.json`)
// and the check every reader applies to it: a `.seekwide/` folder can arrive
// with a repository, so a file of any other form is refused as damaged. The
// problem names the field, never its value.

/** @import { YoutubeSource, YoutubeTables } from './youtube-data.js' */

import { TABLE_LIMITS } from './csv.js';
import { hasCounts, hasKeys, headProblem, isCount, isFilledList, isPeriod, isTrimmedText } from './record.js';
import { NAME_CHARS, YOUTUBE_SOURCES } from './youtube-data.js';

export const YOUTUBE_IMPORT_SCHEMA_VERSION = 1;

/**
 * @typedef {YoutubeTables & {
 *   schema_version: 1, source: YoutubeSource, imported_at: string,
 *   file: {path: string, format: 'csv'|'zip'|'xlsx', bytes: number, sha256: string},
 * }} YoutubeImport
 *   One export of YouTube Studio's traffic sources or of its YouTube search terms.
 */

const FORM = {
  sources: YOUTUBE_SOURCES, what: 'a YouTube Studio export', version: YOUTUBE_IMPORT_SCHEMA_VERSION, isPath: isTrimmedText,
  keys: ['schema_version', 'source', 'imported_at', 'file', 'period', 'total', 'rows', 'truncated_at', 'counts'],
};
const MAX_HOURS = 1e9;

/** @param {unknown} value */
const isHours = (value) => value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= MAX_HOURS);

/**
 * @param {unknown} value
 * @param {YoutubeSource} source
 * @returns {string|null}
 */
export function youtubeImportProblem(value, source) {
  const head = headProblem(value, source, FORM);
  if (head !== null) return head;
  const data = /** @type {Record<string, any>} */ (value);
  if (!isPeriod(data.period)) return 'period is not valid';
  if (!hasKeys(data.total, ['views', 'watch_hours']) || !isCount(data.total.views) || !isHours(data.total.watch_hours)) return 'total is not valid';
  if (!isFilledList(data.rows, TABLE_LIMITS.maxRows)) return 'rows is not a list';
  /** @type {Set<string>} */
  const names = new Set();
  let last = null;
  for (const row of data.rows) {
    if (!hasKeys(row, ['name', 'views', 'watch_hours']) || !isTrimmedText(row.name, NAME_CHARS) || !isCount(row.views) || !isHours(row.watch_hours)) return 'rows has an entry that is not valid';
    if (names.has(row.name)) return 'rows names an entry twice';
    if (last !== null && (row.views > last.views || (row.views === last.views && row.name <= last.name))) return 'rows are not in order';
    names.add(row.name);
    last = row;
  }
  if (!(data.truncated_at === null || (isCount(data.truncated_at) && data.truncated_at > 0))) return 'truncated_at is not valid';
  const counts = data.counts;
  return hasCounts(counts, ['tables', 'other_tables', 'skipped_rows', 'merged_rows']) && counts.other_tables < counts.tables ? null : 'counts does not hold valid numbers';
}
