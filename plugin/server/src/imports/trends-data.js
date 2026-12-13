// Google Trends' "Related queries": the searches people made together with the
// term typed in Google Trends, each with a relative interest and a change. A
// real download, read on 2026-12-13 (docs/IMPORTS.md), is a CSV file without a
// byte order mark, text quoted and numbers not, with no final line end, headed
//
//   "query","search interest","increase percent"
//   "some query",100,"-50%"
//   "another query",12,"Breakout"
//
// The interest is a whole number from 0 to 100, relative to the searched term,
// not a count of searches. The change is "Breakout" or a percentage, with a
// comma between thousands ("2,650%"). The file never names the searched term;
// whether it is the top or the rising list, the dates and the region are only
// in its name. The same box offers topics, and the chart above it the interest
// over time: both are refused, with which file to download instead. The queries
// are related to the searched term, often not to the site: they feed no check
// and change no score.

/** @import { Cell } from './xlsx.js' */

import { fold } from './columns.js';
import { ImportError, malformed } from './errors.js';
import { queryText } from './search-data.js';
import { parseCount, parseDate } from './values.js';

export const TRENDS_SOURCES = /** @type {const} */ (['google_trends_related']);
/** @typedef {typeof TRENDS_SOURCES[number]} TrendsSource */

/** The lists a Related queries box gives, in the order they are stored and shown; `unknown` when the file name says neither. */
export const TRENDS_KINDS = /** @type {const} */ (['rising', 'top', 'unknown']);
/** @typedef {typeof TRENDS_KINDS[number]} TrendsKind */

/** Queries kept at most per list: a real list has about 50. */
export const MAX_TRENDS_ROWS = 500;
/** Queries of each list a tool result and the report show. */
export const TRENDS_LISTED = 25;
/** The region in a file name: a country code, optionally with a subdivision (`US-CA`) and a metro area (`US-NY-501`). */
export const GEO = /^[A-Z]{2}(?:-[A-Z0-9]{1,3}(?:-\d{1,4})?)?$/;

const HEADER = ['query', 'search interest', 'increase percent'];
const TOPICS_HEADER = ['topic', 'search interest', 'increase percent'];
const HOW = 'In Google Trends, scroll down to Related queries and download the top and the rising list with the ↓ button: the file\'s first line is "query","search interest","increase percent".';
const CHANGE = /^([+-]?)(\d{1,3}(?:,\d{3})+|\d+)%$/;
// The region is read apart from the dates: one Seekwide cannot read leaves the dates as they are.
const NAME = /^searched_with_(?:top|rising)-searches_queries_(?:([^_]{1,20})_)?(\d{8})-\d{4}_(\d{8})-\d{4}(?:\D|$)/;

/**
 * @typedef {{query: string, interest: number, change: 'breakout'|number}} TrendsRow
 *   `interest`: 0 to 100, relative to the searched term; `change`: 'breakout' or the rise in percent, as the file states it.
 */

/**
 * @typedef {Object} TrendsTables
 * @property {TrendsRow[]} rows  In the order of their kind (`compareTrends`); at most `MAX_TRENDS_ROWS`.
 * @property {{skipped_rows: number, merged_rows: number, beyond_limit: number}} counts
 *   `skipped_rows`: rows without a query; `merged_rows`: rows that repeated a query (compared folded), of which the
 *   first is kept; `beyond_limit`: queries past `MAX_TRENDS_ROWS`, which are not kept.
 */

/** @param {'breakout'|number} change */
const changeRank = (change) => (change === 'breakout' ? Infinity : change);
/** @param {string} a @param {string} b */
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The order of a list: a rising list by its change (breakout first), then interest; the others by interest. Ties by query.
 * @param {TrendsKind} kind
 * @returns {(a: TrendsRow, b: TrendsRow) => number}
 */
export function compareTrends(kind) {
  if (kind === 'rising') return (a, b) => changeRank(b.change) - changeRank(a.change) || b.interest - a.interest || byText(a.query, b.query);
  return (a, b) => b.interest - a.interest || byText(a.query, b.query);
}

/**
 * What the name of a Related queries download says: the list, and the dates and region when the name has Google
 * Trends' form `searched_with_<top|rising>-searches_queries_<GEO>_<YYYYMMDD>-<HHMM>_<YYYYMMDD>-<HHMM>.csv`.
 * The times of day are not kept; a region that is not a `GEO` code is null, and the dates are kept all the same.
 * @param {string} name  The file's base name.
 * @returns {{kind: TrendsKind, period: {start: string, end: string}|null, geo: string|null}}
 */
export function trendsFileName(name) {
  const kind = name.includes('rising-searches') ? 'rising' : name.includes('top-searches') ? 'top' : 'unknown';
  const match = NAME.exec(name);
  if (match === null) return { kind, period: null, geo: null };
  const day = (/** @type {string} */ digits) => parseDate(`${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`);
  const start = day(match[2]);
  const end = day(match[3]);
  const geo = match[1] === undefined ? null : match[1].toUpperCase();
  return { kind, period: start !== null && end !== null && start <= end ? { start, end } : null, geo: geo !== null && GEO.test(geo) ? geo : null };
}

/**
 * The change of a row: 'breakout', or a whole percentage such as -50 or 2650; null for anything else, an empty cell included.
 * @param {Cell|undefined} cell
 * @returns {'breakout'|number|null}
 */
export function parseChange(cell) {
  const text = typeof cell === 'string' ? cell.trim() : '';
  if (text.toLowerCase() === 'breakout') return 'breakout';
  const match = CHANGE.exec(text);
  if (match === null) return null;
  const value = Number(match[2].replace(/,/g, ''));
  if (!Number.isSafeInteger(value)) return null;
  // "-0%" is 0, never -0.
  return match[1] === '-' && value !== 0 ? -value : value;
}

/** @param {Cell|undefined} cell */
const textOf = (cell) => (typeof cell === 'number' ? String(cell) : typeof cell === 'string' ? cell.trim() : '');
/** @param {Cell[]} row */
const isBlank = (row) => row.every((cell) => textOf(cell) === '');
/** @param {Cell[]} row @param {string[]} header */
const headed = (row, header) => row.length === header.length && header.every((name, i) => textOf(row[i]) === name);

/**
 * The queries of a Related queries download.
 *
 * Guarantees: deterministic; every query is `queryText` of its cell and no two are the same once folded; refuses the
 * topics and the interest over time downloads with which file to download instead, any other file without exactly one
 * table headed "query","search interest","increase percent", a row with more cells than that, an interest that is not
 * a whole number from 0 to 100 and a change that is neither Breakout nor a percentage, naming the row and the column,
 * never a value.
 * @param {{rows: Cell[][]}[]} tables
 * @param {TrendsKind} kind  The list the file name says it is, for the order.
 * @returns {TrendsTables}
 */
export function trendsTables(tables, kind) {
  const found = tables.filter(({ rows }) => headed(rows[0] ?? [], HEADER));
  if (found.length === 0) {
    if (tables.some(({ rows }) => headed(rows[0] ?? [], TOPICS_HEADER))) {
      throw new ImportError('UNSUPPORTED', 'This is a Related topics download of Google Trends. Topics are names of things (a person, a place, a product), not the words people searched, so Seekwide does not use them. In the same box, switch to Related queries and download the top and the rising list.');
    }
    if (tables.some(({ rows }) => (rows[0]?.length ?? 0) >= 2 && textOf(rows[0][0]) === 'Time')) {
      throw new ImportError('UNSUPPORTED', 'This is the Interest over time download of Google Trends: it holds the interest in the searched term by date and no searches, so Seekwide does not use it. Scroll down to Related queries and download the top and the rising list instead.');
    }
    throw new ImportError('UNSUPPORTED', `The file is not a Related queries download of Google Trends. ${HOW}`);
  }
  if (found.length > 1) throw new ImportError('UNSUPPORTED', 'The file has more than one table of related queries. Import one Google Trends download at a time.');
  const { rows } = found[0];
  /** @type {Map<string, TrendsRow>} */
  const byKey = new Map();
  let skipped = 0;
  let merged = 0;
  rows.slice(1).forEach((row, index) => {
    if (isBlank(row)) return;
    const where = `row ${index + 2}`;
    if (row.length > HEADER.length) throw malformed(`${where} has more cells than the header has columns`);
    const text = queryText(row[0]);
    if (text === '') {
      skipped += 1;
      return;
    }
    const interest = parseCount(row[1]);
    if (interest === undefined || interest > 100) throw malformed(`in ${where}, the search interest column is not a whole number from 0 to 100`);
    const change = parseChange(row[2]);
    if (change === null) throw malformed(`in ${where}, the increase percent column is neither Breakout nor a whole percentage`);
    const key = fold(text);
    // A query written twice: the first row is Google Trends' own, so it is kept as it is.
    if (byKey.has(key)) {
      merged += 1;
      return;
    }
    byKey.set(key, { query: text, interest, change });
  });
  const list = [...byKey.values()].sort(compareTrends(kind));
  if (list.length === 0) throw new ImportError('EMPTY', 'The file lists no query. Google Trends shows none when too few people searched: try a broader term, a larger region or a longer time range, and download again.');
  return {
    rows: list.slice(0, MAX_TRENDS_ROWS),
    counts: { skipped_rows: skipped, merged_rows: merged, beyond_limit: Math.max(0, list.length - MAX_TRENDS_ROWS) },
  };
}
