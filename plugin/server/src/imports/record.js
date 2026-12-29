// What the stored forms of all imports have in common. A `.seekwide/` folder
// can arrive with a repository, so every reader checks the whole file and
// refuses one of any other form as damaged. A problem names the field, never
// its value.

import { stripHidden } from '../util/strings.js';
import { MAX_URL_LENGTH, normalizeUrl } from '../util/url.js';
import { IMPORT_MAX_BYTES } from './read-file.js';
import { parseDate } from './values.js';

/** Line breaks and tabs, which the imports turn into spaces. */
const BREAKS = /[\t\n\r\u2028\u2029]/;
const SHA256 = /^[0-9a-f]{64}$/;
const PATH_CHARS = 300;

/** An object that is not a list. @param {unknown} value @returns {value is Record<string, any>} */
export const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
/** A whole number of 0 or more. @param {unknown} value */
export const isCount = (value) => Number.isSafeInteger(value) && /** @type {number} */ (value) >= 0;
/**
 * Whether an object has exactly the given keys, so a planted file cannot carry anything the plugin does not write.
 * @param {unknown} value @param {readonly string[]} keys
 */
export const hasKeys = (value, keys) => isObject(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
/** `hasKeys`, with a count under every key. @param {unknown} value @param {readonly string[]} keys */
export const hasCounts = (value, keys) => hasKeys(value, keys) && keys.every((key) => isCount(/** @type {Record<string, unknown>} */ (value)[key]));
/**
 * Text as the imports write it: clipped, on one line, without the characters `stripHidden` removes; it may be empty.
 * Format characters a script needs, such as the zero-width non-joiner of Persian, stay (review of 2026-11-13).
 * @param {unknown} value @param {number} max
 */
export const isText = (value, max) => typeof value === 'string' && value.length <= max && stripHidden(value) === value && !BREAKS.test(value);
/** `isText` that is not empty. @param {unknown} value @param {number} max */
export const isFilledText = (value, max) => isText(value, max) && value !== '';
/** `isFilledText` without spaces at its ends. @param {unknown} value @param {number} max */
export const isTrimmedText = (value, max) => isFilledText(value, max) && /** @type {string} */ (value).trim() === value;
/** A time that exists, in the form `Date.prototype.toISOString` writes. @param {unknown} value */
export const isTime = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString() === value;
/** A day that exists, written YYYY-MM-DD, from the year 2000 on; never null. @param {unknown} value */
export const isDate = (value) => typeof value === 'string' && parseDate(value) === value;
/** A `start` and an `end` that are days as `isDate` takes them, the start not after the end. @param {Record<string, any>} period */
export const isRange = (period) => isDate(period.start) && isDate(period.end) && period.start <= period.end;
/** The days an import covers and nothing else, or null when they are not known. @param {unknown} period */
export const isPeriod = (period) => period === null || (hasKeys(period, ['start', 'end']) && isRange(/** @type {Record<string, any>} */ (period)));
/** The filters an export states, at most `max`, each a short name and a short value. @param {unknown} filters @param {number} max */
export const isFilterList = (filters, max) => Array.isArray(filters) && filters.length <= max
  && filters.every((row) => hasKeys(row, ['name', 'value']) && isText(row.name, 200) && isText(row.value, 200));
/** A web address as the imports write it: normalized, http(s) and not too long. @param {unknown} value */
export const isUrl = (value) => typeof value === 'string' && value.length <= MAX_URL_LENGTH && normalizeUrl(value) === value;
/** A list with at least one and at most `max` entries. @param {unknown} value @param {number} max @returns {value is any[]} */
export const isFilledList = (value, max) => Array.isArray(value) && value.length > 0 && value.length <= max;

/**
 * Whether a value describes an imported file as the plugin does.
 * @param {unknown} file
 * @param {(path: unknown, max: number) => boolean} isPath  The kind's own check of the path. Every import cleans the path
 *   in the same way before it is stored; the checks differ in strictness because each kind once had a copy of its own, and
 *   that was kept. Only Google Trends has a reason for its own: it stores the file's name without the folders.
 */
export function isFileEntry(file, isPath) {
  if (!hasKeys(file, ['path', 'format', 'bytes', 'sha256'])) return false;
  const { path, format, bytes, sha256 } = /** @type {Record<string, any>} */ (file);
  return isPath(path, PATH_CHARS) && ['csv', 'zip', 'xlsx'].includes(format) && isCount(bytes) && bytes <= IMPORT_MAX_BYTES && typeof sha256 === 'string' && SHA256.test(sha256);
}

/**
 * The first problem of the fields that the imports of AI reports, links, reviews, YouTube, social search terms, reach
 * and keywords begin with (version, source, time and file), or null. The other kinds begin differently: site-wide and
 * page exports, logs and Google Trends check these fields themselves.
 * @param {unknown} value
 * @param {string} source  The source the file name says it holds.
 * @param {{sources: readonly string[], what: string, keys: readonly string[], version: number, isPath?: typeof isText}} form
 *   `what` names the kind of import in the message for another source.
 * @returns {string|null}
 */
export function headProblem(value, source, { sources, what, keys, version, isPath = isText }) {
  if (!sources.includes(source)) return `the source is not ${what}`;
  if (!hasKeys(value, keys)) return 'the file has fields the plugin does not write, or lacks some';
  const data = /** @type {Record<string, any>} */ (value);
  if (data.schema_version !== version) return 'schema_version is not one this version reads';
  if (data.source !== source) return 'source does not match the file name';
  if (!isTime(data.imported_at)) return 'imported_at is not a date';
  return isFileEntry(data.file, isPath) ? null : 'file is not a valid description of the imported file';
}
