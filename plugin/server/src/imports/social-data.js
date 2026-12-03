// Search terms on social platforms, from a table the user fills in. TikTok,
// Instagram, Facebook, Pinterest and the others show some of the searches that
// led people to a post in their own analytics screens, but none of the exports
// they document holds those terms (docs/IMPORTS.md, 2026-12-03). So the user
// copies what the screen shows into a table of their own:
//
//   Platform,Search term,Views,Share (%)
//   TikTok,dried apricots,1200,
//   TikTok,malatya apricot,,12.5
//   Instagram,turkish nuts,,
//
// Views and Share are optional: TikTok shows a share per term, and other
// platforms show the term alone. The headers may also be written in Turkish
// (Platform, Arama terimi, Görüntülenme, Pay (%)). The table is a CSV file or
// the first matching sheet of an Excel workbook. Seekwide sends nothing to
// the platforms; the terms are what the user typed.

/** @import { Cell } from './xlsx.js' */

import { clip, collapseWhitespace } from '../util/strings.js';
import { fold } from './columns.js';
import { ImportError, malformed } from './errors.js';
import { parseCount } from './values.js';

export const SOCIAL_SOURCES = /** @type {const} */ (['social_search_terms']);
/** @typedef {typeof SOCIAL_SOURCES[number]} SocialSource */

/** The social platforms whose search terms can be entered, in the order reports list them. YouTube has its own exports. */
export const SOCIAL_PLATFORMS = /** @type {const} */ (['tiktok', 'instagram', 'facebook', 'pinterest', 'threads', 'x', 'linkedin', 'reddit', 'snapchat']);
/** @typedef {typeof SOCIAL_PLATFORMS[number]} SocialPlatform */

/** How reports name each platform. */
export const PLATFORM_NAMES = Object.freeze(/** @type {Record<SocialPlatform, string>} */ ({
  tiktok: 'TikTok', instagram: 'Instagram', facebook: 'Facebook', pinterest: 'Pinterest', threads: 'Threads', x: 'X', linkedin: 'LinkedIn', reddit: 'Reddit', snapchat: 'Snapchat',
}));

/** The longest search term kept. */
export const TERM_CHARS = 100;

/** The header of the table, in English, as the template has it. */
export const TEMPLATE_HEADER = 'Platform,Search term,Views,Share (%)';

const HOW = `Make a table with the header row "${TEMPLATE_HEADER}" (CSV, or a sheet of an Excel workbook), one row per search term as the platform's analytics shows it, and import that file.`;

/** Header names, folded, for each column. */
const HEADERS = /** @type {const} */ ({
  platform: ['platform'],
  term: ['search term', 'term', 'arama terimi', 'terim'],
  views: ['views', 'goruntulenme'],
  share: ['share (%)', 'share', 'pay (%)', 'pay'],
});

/** Names of the platforms as people write them, folded. */
const PLATFORM_ALIASES = new Map(/** @type {[string, SocialPlatform][]} */ ([
  ...SOCIAL_PLATFORMS.map((platform) => /** @type {[string, SocialPlatform]} */ ([platform, platform])),
  ['tik tok', 'tiktok'], ['twitter', 'x'], ['x (twitter)', 'x'], ['linked in', 'linkedin'], ['fb', 'facebook'], ['ig', 'instagram'],
]));

const SHARE = /^(\d{1,3}(?:[.,]\d{1,2})?)\s*%?$/;

/**
 * @typedef {Object} SocialTerm
 * @property {SocialPlatform} platform
 * @property {string} term
 * @property {number|null} views  Views the platform credits to the term, when the user entered them.
 * @property {number|null} share  The share of the post's search views, in percent, when the user entered it.
 */

/**
 * @typedef {Object} SocialTables
 * @property {SocialTerm[]} rows  By platform in the order of SOCIAL_PLATFORMS, then most views, the largest share, and the term.
 * @property {{skipped_rows: number, merged_rows: number}} counts
 */

/** @param {Cell|undefined} cell */
const textOf = (cell) => (typeof cell === 'number' ? String(cell) : typeof cell === 'string' ? cell.trim() : '');
/** @param {Cell[]} row */
const isBlank = (row) => row.every((cell) => textOf(cell) === '');
/** @param {Cell[]} header @param {readonly string[]} names */
const columnOf = (header, names) => header.findIndex((cell) => typeof cell === 'string' && cell.length <= 100 && names.includes(fold(cell)));

/**
 * A share in percent, written 12.5, 12,5 or 12.5 %, or null for an empty cell.
 * @param {Cell|undefined} cell
 * @param {string} where
 */
function shareOf(cell, where) {
  if (typeof cell === 'number') {
    if (Number.isFinite(cell) && cell >= 0 && cell <= 100) return Math.round(cell * 100) / 100;
    throw malformed(`${where} has a share that is not between 0 and 100`);
  }
  const text = textOf(cell);
  if (text === '') return null;
  const match = SHARE.exec(text);
  const value = match === null ? NaN : Number(match[1].replace(',', '.'));
  if (!(value >= 0 && value <= 100)) throw malformed(`${where} has a share Seekwide cannot read: write a number between 0 and 100, such as 12.5`);
  return value;
}

/** @param {number|null} a @param {number|null} b */
const descending = (a, b) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : b - a);

/**
 * The search terms of the table the user filled in.
 * @param {{rows: Cell[][]}[]} tables
 * @returns {SocialTables}
 */
export function socialTables(tables) {
  const found = tables.filter(({ rows }) => {
    const header = rows[0] ?? [];
    return columnOf(header, HEADERS.platform) !== -1 && columnOf(header, HEADERS.term) !== -1;
  });
  if (found.length === 0) throw new ImportError('UNSUPPORTED', `The file has no table with the columns Platform and Search term. ${HOW}`);
  if (found.length > 1) throw new ImportError('UNSUPPORTED', 'The file has more than one table with the columns Platform and Search term. Keep the terms in one table, or import one file per table.');
  const { rows } = found[0];
  const header = rows[0];
  const [platform, term, views, share] = [HEADERS.platform, HEADERS.term, HEADERS.views, HEADERS.share].map((names) => columnOf(header, names));
  /** @type {Map<string, SocialTerm>} */
  const byKey = new Map();
  let skipped = 0;
  let merged = 0;
  rows.slice(1).forEach((row, index) => {
    if (isBlank(row)) return;
    const where = `row ${index + 2}`;
    if (row.length > header.length) throw malformed(`${where} has more values than the header has columns`);
    const named = PLATFORM_ALIASES.get(fold(textOf(row[platform])));
    if (named === undefined) {
      throw new ImportError('UNSUPPORTED', `The Platform of ${where} is not one Seekwide knows. Write one of ${SOCIAL_PLATFORMS.map((p) => PLATFORM_NAMES[p]).join(', ')}. YouTube's search terms come from YouTube Studio's own export instead.`);
    }
    const text = clip(collapseWhitespace(textOf(row[term])), TERM_CHARS);
    if (text === '') {
      skipped += 1;
      return;
    }
    let count = null;
    if (views !== -1 && textOf(row[views]) !== '') {
      const value = parseCount(row[views]);
      if (value === undefined) throw malformed(`${where} has views that are not a whole number`);
      count = value;
    }
    const part = share === -1 ? null : shareOf(row[share], where);
    const key = `${named}\n${fold(text)}`;
    const known = byKey.get(key);
    if (known === undefined) {
      byKey.set(key, { platform: named, term: text, views: count, share: part });
      return;
    }
    // The same term from several posts: the views add up; shares of different posts do not.
    merged += 1;
    known.views = known.views === null || count === null ? null : known.views + count;
    known.share = null;
    if (known.views !== null && !Number.isSafeInteger(known.views)) throw malformed('the views add up to more than a number Seekwide can count exactly');
  });
  const list = [...byKey.values()].sort((a, b) =>
    SOCIAL_PLATFORMS.indexOf(a.platform) - SOCIAL_PLATFORMS.indexOf(b.platform)
    || descending(a.views, b.views)
    || descending(a.share, b.share)
    || (a.term < b.term ? -1 : a.term > b.term ? 1 : 0));
  if (list.length === 0) throw new ImportError('EMPTY', `The table has no search term. ${HOW}`);
  return { rows: list, counts: { skipped_rows: skipped, merged_rows: merged } };
}
