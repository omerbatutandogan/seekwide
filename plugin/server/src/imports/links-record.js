// The stored form of a Links report import (`.seekwide/imports/<source>.json`)
// and the check every reader applies to it: a `.seekwide/` folder can arrive
// with a repository, so a file of any other form is refused as damaged. The
// problem names the field, never its value.

/** @import { LinkSource, LinkTables } from './links-data.js' */

import { TABLE_LIMITS } from './csv.js';
import { LINK_SOURCES } from './links-data.js';
import { hasCounts, hasKeys, headProblem, isCount, isDate, isUrl } from './record.js';

export const LINK_IMPORT_SCHEMA_VERSION = 1;

/**
 * @typedef {LinkTables & {
 *   schema_version: 1, source: LinkSource, imported_at: string,
 *   file: {path: string, format: 'csv'|'zip'|'xlsx', bytes: number, sha256: string},
 * }} LinkImport
 *   One imported table of Search Console's Links report. The report states no period: it is what Google knew when it
 *   was exported.
 */

const FORM = {
  sources: LINK_SOURCES, what: 'a Links report', version: LINK_IMPORT_SCHEMA_VERSION,
  keys: ['schema_version', 'source', 'imported_at', 'file', 'targets', 'linking', 'counts'],
};

/** Whether a value is a table with no more rows than the import keeps, and with rows exactly when the file holds it. @param {unknown} rows @param {boolean} held */
const isTable = (rows, held) => Array.isArray(rows) && rows.length <= TABLE_LIMITS.maxRows && (rows.length > 0) === held;

/**
 * @param {any} rows
 * @param {boolean} held  Whether the file holds this table.
 * @returns {string|null}
 */
function targetsProblem(rows, held) {
  if (!isTable(rows, held)) return 'targets is not a list of pages';
  let last = null;
  for (const row of rows) {
    if (!hasKeys(row, ['url', 'links', 'sites']) || !isUrl(row.url) || !isCount(row.links) || !isCount(row.sites) || row.sites > row.links) {
      return 'targets has a row whose address is not a normalized http(s) URL or whose counts are not valid';
    }
    if (last !== null && (row.links > last.links || (row.links === last.links && row.url <= last.url))) return 'targets are not in order or name an address twice';
    last = row;
  }
  return null;
}

/**
 * @param {any} rows
 * @param {boolean} held  Whether the file holds this table.
 * @returns {string|null}
 */
function linkingProblem(rows, held) {
  if (!isTable(rows, held)) return 'linking is not a list of pages';
  let last = null;
  for (const row of rows) {
    if (!hasKeys(row, ['url', 'last_crawled']) || !isUrl(row.url) || !isDate(row.last_crawled)) {
      return 'linking has a row whose address is not a normalized http(s) URL or whose date is not valid';
    }
    if (last !== null && (row.last_crawled > last.last_crawled || (row.last_crawled === last.last_crawled && row.url <= last.url))) return 'linking is not in order or names an address twice';
    last = row;
  }
  return null;
}

/**
 * @param {unknown} value
 * @param {LinkSource} source
 * @returns {string|null}
 */
export function linkImportProblem(value, source) {
  const head = headProblem(value, source, FORM);
  if (head !== null) return head;
  const { targets, linking, counts } = /** @type {Record<string, any>} */ (value);
  // The report's table of linked pages, or its latest links: a file holds one of the two.
  const top = source === 'google_search_console_links';
  const problem = targetsProblem(targets, top) ?? linkingProblem(linking, !top);
  if (problem !== null) return problem;
  return hasCounts(counts, ['tables', 'other_tables', 'skipped_rows', 'merged_rows']) ? null : 'counts does not hold valid numbers';
}
