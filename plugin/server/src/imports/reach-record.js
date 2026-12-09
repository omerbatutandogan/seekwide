// The stored form of an import of reach on a social platform
// (`.seekwide/imports/<source>.json`) and the check every reader applies to
// it: a `.seekwide/` folder can arrive with a repository, so a file of any
// other form is refused as damaged. The problem names the field, never its
// value.

/** @import { InstagramTables, ReachSource, TiktokTables, XTables } from './reach-data.js' */

import { IMPORT_MAX_BYTES } from './read-file.js';
import { IG_COUNTS, IG_POST, IG_TYPE_KEYS, MAX_DAYS, REACH_SOURCES, TOP_POSTS } from './reach-data.js';
import { parseDate } from './values.js';

export const REACH_IMPORT_SCHEMA_VERSION = 1;

/**
 * @typedef {{schema_version: 1, imported_at: string, file: {path: string, format: 'csv'|'zip'|'xlsx', bytes: number, sha256: string}}} ReachBase
 * @typedef {ReachBase & TiktokTables & {source: 'tiktok_overview'}} TiktokImport  TikTok Studio's Overview, by day.
 * @typedef {ReachBase & XTables & {source: 'x_post_analytics'}} XImport  X's content export, summed, with its top posts.
 * @typedef {ReachBase & InstagramTables & {source: 'instagram_content'}} InstagramImport  Meta Business Suite's Instagram content export, summed, with its top posts.
 * @typedef {TiktokImport|XImport|InstagramImport} ReachImport
 */

const SHA256 = /^[0-9a-f]{64}$/;
const X_POST = /^https:\/\/(?:x|twitter)\.com\/[A-Za-z0-9_]{1,15}\/status\/\d{1,25}$/;
const PATH_BREAKS = /[\u0000-\u001f\u007f]/;
const TIKTOK_KEYS = ['video_views', 'profile_views', 'likes', 'comments', 'shares'];
const X_TOTALS = ['posts', 'impressions', 'likes', 'engagements', 'new_follows', 'profile_visits', 'url_clicks'];
const IG_TOTALS = ['posts', ...IG_COUNTS];

/** @param {unknown} value */
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
/** @param {unknown} value */
const isCount = (value) => Number.isSafeInteger(value) && /** @type {number} */ (value) >= 0;
/** @param {unknown} value */
const isSigned = (value) => Number.isSafeInteger(value);
/** @param {unknown} value @param {string[]} keys */
const hasKeys = (value, keys) => isObject(value) && Object.keys(/** @type {object} */ (value)).length === keys.length && keys.every((key) => Object.hasOwn(/** @type {object} */ (value), key));
/** @param {unknown} value */
const isTime = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString() === value;
/** @param {unknown} value */
const isDay = (value) => typeof value === 'string' && parseDate(value) === value;
/** @param {string} day @param {number} offset */
const addDays = (day, offset) => new Date(Date.parse(`${day}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);

/**
 * @param {unknown} value
 * @param {ReachSource} source
 * @returns {string|null}
 */
export function reachImportProblem(value, source) {
  if (!REACH_SOURCES.includes(source)) return 'the source is not a social reach export';
  const keys = source === 'tiktok_overview'
    ? ['schema_version', 'source', 'imported_at', 'file', 'period', 'days', 'totals', 'counts']
    : source === 'x_post_analytics'
      ? ['schema_version', 'source', 'imported_at', 'file', 'period', 'totals', 'top', 'counts']
      : ['schema_version', 'source', 'imported_at', 'file', 'period', 'totals', 'by_type', 'top', 'counts'];
  if (!hasKeys(value, keys)) return 'the file has fields the plugin does not write, or lacks some';
  const data = /** @type {Record<string, any>} */ (value);
  if (data.schema_version !== REACH_IMPORT_SCHEMA_VERSION) return 'schema_version is not one this version reads';
  if (data.source !== source) return 'source does not match the file name';
  if (!isTime(data.imported_at)) return 'imported_at is not a date';
  const file = data.file;
  if (!hasKeys(file, ['path', 'format', 'bytes', 'sha256']) || typeof file.path !== 'string' || file.path.length === 0 || file.path.length > 300 || PATH_BREAKS.test(file.path)
    || !['csv', 'zip', 'xlsx'].includes(file.format) || !isCount(file.bytes) || file.bytes > IMPORT_MAX_BYTES || !SHA256.test(String(file.sha256))) {
    return 'file is not a valid description of the imported file';
  }
  const period = data.period;
  const froms = source === 'tiktok_overview' ? ['file_name', 'user'] : ['file_name', 'posts'];
  if (!hasKeys(period, ['start', 'end', 'from']) || !isDay(period.start) || !isDay(period.end) || period.start > period.end || !froms.includes(period.from)) return 'period is not valid';
  return source === 'tiktok_overview' ? tiktokProblem(data) : source === 'x_post_analytics' ? xProblem(data) : instagramProblem(data);
}

/** @param {Record<string, any>} data */
function tiktokProblem(data) {
  if (!Array.isArray(data.days) || data.days.length === 0 || data.days.length > MAX_DAYS) return 'days is not a list';
  /** @type {Record<string, number>} */
  const sums = Object.fromEntries(TIKTOK_KEYS.map((key) => [key, 0]));
  let negative = 0;
  for (const [index, day] of data.days.entries()) {
    if (!hasKeys(day, ['date', ...TIKTOK_KEYS]) || day.date !== addDays(data.period.start, index) || !TIKTOK_KEYS.every((key) => isSigned(day[key]))) return 'days has an entry that is not valid';
    for (const key of TIKTOK_KEYS) {
      sums[key] += day[key];
      if (day[key] < 0) negative += 1;
    }
  }
  if (data.days[data.days.length - 1].date !== data.period.end) return 'period does not match the days';
  if (!hasKeys(data.totals, TIKTOK_KEYS) || !TIKTOK_KEYS.every((key) => data.totals[key] === sums[key])) return 'totals do not add up';
  if (!hasKeys(data.counts, ['negative_values']) || data.counts.negative_values !== negative) return 'counts does not hold valid numbers';
  return null;
}

/** @param {Record<string, any>} data */
function xProblem(data) {
  if (!hasKeys(data.totals, X_TOTALS) || !X_TOTALS.every((key) => isCount(data.totals[key])) || data.totals.posts === 0) return 'totals is not valid';
  if (!Array.isArray(data.top) || data.top.length === 0 || data.top.length > Math.min(TOP_POSTS, data.totals.posts)) return 'top is not a list';
  let last = null;
  for (const post of data.top) {
    if (!hasKeys(post, ['date', 'url', 'impressions', 'engagements', 'url_clicks', 'profile_visits']) || !isDay(post.date) || post.date < data.period.start || post.date > data.period.end
      || !(post.url === null || (typeof post.url === 'string' && X_POST.test(post.url)))
      || !['impressions', 'engagements', 'url_clicks', 'profile_visits'].every((key) => isCount(post[key]) && post[key] <= data.totals[key])) {
      return 'top has an entry that is not valid';
    }
    if (last !== null) {
      const order = post.url_clicks - last.url_clicks || post.impressions - last.impressions || (last.date < post.date ? -1 : last.date > post.date ? 1 : 0) || (String(last.url) < String(post.url) ? -1 : String(last.url) > String(post.url) ? 1 : 0);
      if (order > 0) return 'top is not in order';
    }
    last = post;
  }
  if (!hasKeys(data.counts, ['skipped_rows']) || !isCount(data.counts.skipped_rows)) return 'counts does not hold valid numbers';
  return null;
}

/** @param {Record<string, any>} data */
function instagramProblem(data) {
  if (!hasKeys(data.totals, IG_TOTALS) || !IG_TOTALS.every((key) => isCount(data.totals[key])) || data.totals.posts === 0) return 'totals is not valid';
  if (!hasKeys(data.by_type, [...IG_TYPE_KEYS])) return 'by_type is not valid';
  for (const key of ['posts', 'views', 'reach']) {
    let sum = 0;
    for (const type of IG_TYPE_KEYS) {
      const entry = data.by_type[type];
      if (!hasKeys(entry, ['posts', 'views', 'reach']) || !isCount(entry[key])) return 'by_type is not valid';
      sum += entry[key];
    }
    if (sum !== data.totals[key]) return 'by_type does not add up to the totals';
  }
  if (!Array.isArray(data.top) || data.top.length === 0 || data.top.length > Math.min(TOP_POSTS, data.totals.posts)) return 'top is not a list';
  let last = null;
  for (const post of data.top) {
    if (!hasKeys(post, ['date', 'url', 'type', ...IG_COUNTS]) || !isDay(post.date) || post.date < data.period.start || post.date > data.period.end
      || !(post.url === null || (typeof post.url === 'string' && IG_POST.test(post.url))) || !IG_TYPE_KEYS.includes(post.type)
      || !IG_COUNTS.every((key) => isCount(post[key]) && post[key] <= data.totals[key])) {
      return 'top has an entry that is not valid';
    }
    if (last !== null) {
      const order = post.views - last.views || post.reach - last.reach || (last.date < post.date ? -1 : last.date > post.date ? 1 : 0) || (String(last.url) < String(post.url) ? -1 : String(last.url) > String(post.url) ? 1 : 0);
      if (order > 0) return 'top is not in order';
    }
    last = post;
  }
  if (!hasKeys(data.counts, ['skipped_rows']) || !isCount(data.counts.skipped_rows)) return 'counts does not hold valid numbers';
  return null;
}
