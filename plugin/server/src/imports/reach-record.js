// The stored form of an import of reach on a social platform
// (`.seekwide/imports/<source>.json`) and the check every reader applies to
// it: a `.seekwide/` folder can arrive with a repository, so a file of any
// other form is refused as damaged. The problem names the field, never its
// value.

/** @import { InstagramTables, ReachSource, TiktokTables, XTables } from './reach-data.js' */

import { IG_COUNTS, IG_POST, IG_TYPE_KEYS, MAX_DAYS, REACH_SOURCES, TOP_POSTS } from './reach-data.js';
import { hasCounts, hasKeys, headProblem, isCount, isDate, isFilledList, isRange } from './record.js';

export const REACH_IMPORT_SCHEMA_VERSION = 1;

/**
 * @typedef {{schema_version: 1, imported_at: string, file: {path: string, format: 'csv'|'zip'|'xlsx', bytes: number, sha256: string}}} ReachBase
 * @typedef {ReachBase & TiktokTables & {source: 'tiktok_overview'}} TiktokImport  TikTok Studio's Overview, by day.
 * @typedef {ReachBase & XTables & {source: 'x_post_analytics'}} XImport  X's content export, summed, with its top posts.
 * @typedef {ReachBase & InstagramTables & {source: 'instagram_content'}} InstagramImport  Meta Business Suite's Instagram content export, summed, with its top posts.
 * @typedef {TiktokImport|XImport|InstagramImport} ReachImport
 */

const X_POST = /^https:\/\/(?:x|twitter)\.com\/[A-Za-z0-9_]{1,15}\/status\/\d{1,25}$/;
const PATH_BREAKS = /[\u0000-\u001f\u007f]/;
const TIKTOK_KEYS = ['video_views', 'profile_views', 'likes', 'comments', 'shares'];
const X_TOTALS = ['posts', 'impressions', 'likes', 'engagements', 'new_follows', 'profile_visits', 'url_clicks'];
const X_FIGURES = ['impressions', 'engagements', 'url_clicks', 'profile_visits'];
const IG_TOTALS = ['posts', ...IG_COUNTS];
const IG_TYPE_FIGURES = ['posts', 'views', 'reach'];

/** @param {unknown} value */
const isSigned = (value) => Number.isSafeInteger(value);
/** @param {string} day @param {number} offset */
const addDays = (day, offset) => new Date(Date.parse(`${day}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);

/** A name of any characters but control characters. @param {unknown} value @param {number} max */
const isPath = (value, max) => typeof value === 'string' && value.length > 0 && value.length <= max && !PATH_BREAKS.test(value);

const SHARED_KEYS = ['schema_version', 'source', 'imported_at', 'file', 'period', 'totals', 'counts'];
/**
 * The fields of each export, where its period can come from, and the check of its figures.
 * @type {Record<ReachSource, {keys: string[], froms: string[], problem: (data: Record<string, any>) => string|null}>}
 */
const EXPORTS = {
  tiktok_overview: { keys: [...SHARED_KEYS, 'days'], froms: ['file_name', 'user'], problem: tiktokProblem },
  x_post_analytics: { keys: [...SHARED_KEYS, 'top'], froms: ['file_name', 'posts'], problem: xProblem },
  instagram_content: { keys: [...SHARED_KEYS, 'by_type', 'top'], froms: ['file_name', 'posts'], problem: instagramProblem },
};

/**
 * @param {unknown} value
 * @param {ReachSource} source
 * @returns {string|null}
 */
export function reachImportProblem(value, source) {
  // An unknown source has no entry here; `headProblem` refuses it before it looks at the keys.
  const { keys, froms, problem } = EXPORTS[source] ?? {};
  const head = headProblem(value, source, { sources: REACH_SOURCES, what: 'a social reach export', keys, version: REACH_IMPORT_SCHEMA_VERSION, isPath });
  if (head !== null) return head;
  const data = /** @type {Record<string, any>} */ (value);
  if (!hasKeys(data.period, ['start', 'end', 'from']) || !isRange(data.period) || !froms.includes(data.period.from)) return 'period is not valid';
  return problem(data);
}

/** @param {Record<string, any>} data */
function tiktokProblem({ days, period, totals, counts }) {
  if (!isFilledList(days, MAX_DAYS)) return 'days is not a list';
  const isDayEntry = (/** @type {any} */ day, /** @type {number} */ index) => hasKeys(day, ['date', ...TIKTOK_KEYS]) && day.date === addDays(period.start, index) && TIKTOK_KEYS.every((key) => isSigned(day[key]));
  if (!days.every(isDayEntry)) return 'days has an entry that is not valid';
  if (days[days.length - 1].date !== period.end) return 'period does not match the days';
  const sum = (/** @type {string} */ key) => days.reduce((/** @type {number} */ total, /** @type {any} */ day) => total + day[key], 0);
  if (!hasKeys(totals, TIKTOK_KEYS) || !TIKTOK_KEYS.every((key) => totals[key] === sum(key))) return 'totals do not add up';
  const negative = days.flatMap((/** @type {any} */ day) => TIKTOK_KEYS.filter((key) => day[key] < 0)).length;
  return hasKeys(counts, ['negative_values']) && counts.negative_values === negative ? null : 'counts does not hold valid numbers';
}

/** What an entry of `top` holds. X's posts are ordered by clicks and impressions, Instagram's by views and reach. */
const X_POST_FORM = { keys: ['date', 'url', ...X_FIGURES], figures: X_FIGURES, address: X_POST, order: ['url_clicks', 'impressions'] };
const IG_POST_FORM = { keys: ['date', 'url', 'type', ...IG_COUNTS], figures: IG_COUNTS, address: IG_POST, order: ['views', 'reach'] };

/** @param {any} post @param {Record<string, any>} data @param {typeof X_POST_FORM | typeof IG_POST_FORM} form */
const isPost = (post, { period, totals }, { keys, figures, address }) => hasKeys(post, keys)
  && isDate(post.date) && post.date >= period.start && post.date <= period.end
  && (post.url === null || (typeof post.url === 'string' && address.test(post.url)))
  && (!keys.includes('type') || IG_TYPE_KEYS.includes(post.type))
  && figures.every((key) => isCount(post[key]) && post[key] <= totals[key]);

/** @param {string} a @param {string} b */
const compareText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
/** The order the import writes: the highest figures first, then the oldest, then by address. @param {any} a @param {any} b @param {string[]} order */
const comparePosts = (a, b, order) => order.map((key) => b[key] - a[key]).find((difference) => difference !== 0)
  ?? (compareText(a.date, b.date) || compareText(String(a.url), String(b.url)));

/**
 * The first problem of the most successful posts of an export and of its counts.
 * @param {Record<string, any>} data  An export whose totals are valid.
 * @param {typeof X_POST_FORM | typeof IG_POST_FORM} form
 * @returns {string|null}
 */
function postsProblem(data, form) {
  const { top, totals, counts } = data;
  if (!isFilledList(top, Math.min(TOP_POSTS, totals.posts))) return 'top is not a list';
  let last = null;
  for (const post of top) {
    if (!isPost(post, data, form)) return 'top has an entry that is not valid';
    if (last !== null && comparePosts(last, post, form.order) > 0) return 'top is not in order';
    last = post;
  }
  return hasCounts(counts, ['skipped_rows']) ? null : 'counts does not hold valid numbers';
}

/** @param {Record<string, any>} totals @param {string[]} keys */
const isTotals = (totals, keys) => hasCounts(totals, keys) && totals.posts > 0;

/** @param {Record<string, any>} data */
function xProblem(data) {
  return isTotals(data.totals, X_TOTALS) ? postsProblem(data, X_POST_FORM) : 'totals is not valid';
}

/** @param {Record<string, any>} data */
function instagramProblem(data) {
  const { totals, by_type: byType } = data;
  if (!isTotals(totals, IG_TOTALS)) return 'totals is not valid';
  if (!hasKeys(byType, IG_TYPE_KEYS)) return 'by_type is not valid';
  const entries = IG_TYPE_KEYS.map((type) => byType[type]);
  for (const key of IG_TYPE_FIGURES) {
    if (!entries.every((entry) => hasKeys(entry, IG_TYPE_FIGURES) && isCount(entry[key]))) return 'by_type is not valid';
    if (entries.reduce((sum, entry) => sum + entry[key], 0) !== totals[key]) return 'by_type does not add up to the totals';
  }
  return postsProblem(data, IG_POST_FORM);
}
