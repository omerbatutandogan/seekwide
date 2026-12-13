// Bing Webmaster Tools' Keyword Research export: the keywords Bing suggests
// around a search, each with Bing's own count of impressions and a list of
// values over time. A real download, read on 2026-12-13 (docs/IMPORTS.md), is
// a CSV file with a byte order mark, every cell quoted, headed
//
//   "Keyword","Trends","Impressions"
//   "some keyword","[69,84,83,100,116,141,155,194,153,207,337,629]","2268"
//
// The trend is a bracketed list of whole numbers, 12 in most rows and 11 in
// some, oldest first as the file gives them; Bing does not say what one value
// covers. The file records no country, language, dates or the keyword that was
// searched. These keywords are related searches, often not about the site:
// only the information check seo.keywords.researched_without_page reads them,
// and they change no score.

/** @import { Cell } from './xlsx.js' */

import { fold } from './columns.js';
import { ImportError, malformed } from './errors.js';
import { queryText } from './search-data.js';
import { parseCount } from './values.js';

export const KEYWORD_SOURCES = /** @type {const} */ (['bing_keyword_research']);
/** @typedef {typeof KEYWORD_SOURCES[number]} KeywordSource */

/** Keywords kept at most, most impressions first. */
export const MAX_KEYWORDS = 5000;
/** Keywords a tool result and the report list. */
export const KEYWORDS_LISTED = 20;
/** Values of a trend at most. */
export const MAX_TREND = 24;

/** The header of the export, folded, in the order the real download has it. */
const HEADER = ['keyword', 'trends', 'impressions'];
const HOW = 'In Bing Webmaster Tools, open Keyword Research, search, and export the table of keywords: its header is Keyword, Trends, Impressions.';
const TREND = /^\[\s*(?:\d+(?:\s*,\s*\d+)*)?\s*\]$/;

/**
 * @typedef {{keyword: string, impressions: number, trend: number[]}} KeywordRow
 *   `trend`: the values of the Trends column, oldest first, as the file gives them.
 */

/**
 * @typedef {Object} KeywordTables
 * @property {KeywordRow[]} keywords  Most impressions first, then by keyword; at most `MAX_KEYWORDS`.
 * @property {{skipped_rows: number, merged_rows: number, beyond_limit: number}} counts
 *   `skipped_rows`: rows without a keyword; `merged_rows`: rows that repeated a keyword (compared folded), of which
 *   the first is kept; `beyond_limit`: keywords past `MAX_KEYWORDS`, which are not kept.
 */

/**
 * The order of keywords in an import: most impressions, then by keyword.
 * @param {KeywordRow} a
 * @param {KeywordRow} b
 * @returns {number}
 */
export function compareKeywords(a, b) {
  return b.impressions - a.impressions || (a.keyword < b.keyword ? -1 : a.keyword > b.keyword ? 1 : 0);
}

/** @param {Cell|undefined} cell */
const textOf = (cell) => (typeof cell === 'number' ? String(cell) : typeof cell === 'string' ? cell.trim() : '');
/** @param {Cell[]} row */
const isBlank = (row) => row.every((cell) => textOf(cell) === '');

/**
 * Whether a table's header is the export's: Keyword, Trends and Impressions, in any order, and nothing else.
 * @param {Cell[]} header
 */
function isKeywordHeader(header) {
  const names = header.map((cell) => (typeof cell === 'string' && cell.length <= 100 ? fold(cell) : ''));
  return names.length === HEADER.length && HEADER.every((name) => names.filter((other) => other === name).length === 1);
}

/**
 * The values of a Trends cell, or null when it is not a bracketed list of at most `MAX_TREND` whole numbers.
 * @param {Cell|undefined} cell
 * @returns {number[]|null}
 */
export function parseTrend(cell) {
  const text = textOf(cell);
  if (text.length > 400 || !TREND.test(text)) return null;
  const values = (text.slice(1, -1).match(/\d+/g) ?? []).map(Number);
  return values.length <= MAX_TREND && values.every((value) => Number.isSafeInteger(value)) ? values : null;
}

/**
 * Which way a trend went: the mean of its last three values against the mean of its first three. 'rising' when it
 * is 20% or more higher, 'falling' when it is 20% or more lower, else 'flat'; null with fewer than six values, so the
 * two ends never share a value. From zero, any rise is 'rising'.
 * @param {number[]} trend
 * @returns {'rising'|'falling'|'flat'|null}
 */
export function trendDirection(trend) {
  if (trend.length < 6) return null;
  const first = trend.slice(0, 3).reduce((sum, value) => sum + value, 0);
  const last = trend.slice(-3).reduce((sum, value) => sum + value, 0);
  if (first === 0) return last > 0 ? 'rising' : 'flat';
  const change = (last - first) / first;
  return change >= 0.2 ? 'rising' : change <= -0.2 ? 'falling' : 'flat';
}

/**
 * The keywords of a Keyword Research export.
 *
 * Guarantees: deterministic; every keyword is `queryText` of its cell and no two are the same once folded; refuses a
 * file without exactly one table headed Keyword, Trends, Impressions, a row with more cells than that, an
 * impression count that is not a whole number and a trend that is not a bracketed list of whole numbers, naming the
 * row and the column, never a value.
 * @param {{rows: Cell[][]}[]} tables
 * @returns {KeywordTables}
 */
export function keywordTables(tables) {
  const found = tables.filter(({ rows }) => isKeywordHeader(rows[0] ?? []));
  if (found.length === 0) throw new ImportError('UNSUPPORTED', `The file is not a Keyword Research export of Bing Webmaster Tools. ${HOW}`);
  if (found.length > 1) throw new ImportError('UNSUPPORTED', 'The file has more than one table of keywords. Import one Keyword Research export at a time.');
  const { rows } = found[0];
  const names = rows[0].map((cell) => fold(String(cell)));
  const [keyword, trends, impressions] = HEADER.map((name) => names.indexOf(name));
  /** @type {Map<string, KeywordRow>} */
  const byKey = new Map();
  let skipped = 0;
  let merged = 0;
  rows.slice(1).forEach((row, index) => {
    if (isBlank(row)) return;
    const where = `row ${index + 2}`;
    if (row.length > HEADER.length) throw malformed(`${where} has more cells than the header has columns`);
    const text = queryText(row[keyword]);
    if (text === '') {
      skipped += 1;
      return;
    }
    const count = parseCount(row[impressions]);
    if (count === undefined) throw malformed(`in ${where}, the Impressions column is not a whole number`);
    const trend = parseTrend(row[trends]);
    if (trend === null) throw malformed(`in ${where}, the Trends column is not a list of at most ${MAX_TREND} whole numbers in brackets`);
    const key = fold(text);
    // A keyword written twice: Bing's figures for one keyword are one estimate, so the first row is kept as it is.
    if (byKey.has(key)) {
      merged += 1;
      return;
    }
    byKey.set(key, { keyword: text, impressions: count, trend });
  });
  const list = [...byKey.values()].sort(compareKeywords);
  if (list.length === 0) throw new ImportError('EMPTY', `The export lists no keyword. ${HOW}`);
  return {
    keywords: list.slice(0, MAX_KEYWORDS),
    counts: { skipped_rows: skipped, merged_rows: merged, beyond_limit: Math.max(0, list.length - MAX_KEYWORDS) },
  };
}
