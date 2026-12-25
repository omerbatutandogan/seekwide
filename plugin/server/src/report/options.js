// The options of a report as the renderers get them: checked and normalized
// before anything is rendered.

/** @import { Run } from '../types.js' */
/** @import { RunComparison } from '../store/compare.js' */
/** @import { SearchEntry } from './search.js' */

import { InputError } from '../util/errors.js';
import { obj, str, text } from './values.js';

const DEFAULT_MAX_URLS = 10;
const LOGO = /^data:image\/(?:png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/;
const REACH = ['tiktok_overview', 'x_post_analytics', 'instagram_content'];

/** @param {unknown} value */
const isString = (value) => typeof value === 'string';
/** @param {unknown} value */
const isPositiveInteger = (value) => Number.isInteger(value) && /** @type {number} */ (value) >= 1;
/** @param {unknown} value */
const isLogo = (value) => typeof value === 'string' && LOGO.test(value);
/** @param {(entry: Record<string, unknown>) => boolean} isEntry @returns {(value: unknown) => boolean} */
const listOf = (isEntry) => (value) => Array.isArray(value) && value.every((entry) => isEntry(obj(entry)));
/** @param {unknown} value */
const isStringsOrNull = (value) => value === null || (Array.isArray(value) && value.every(isString));

/** @param {unknown} value */
const isReviews = (value) => obj(obj(value).data).source === 'google_play_reviews' && isStringsOrNull(obj(value).declared);

/** @param {unknown} value */
function isKeywords(value) {
  const { data, google, places } = obj(value);
  return obj(data).source === 'bing_keyword_research' && (google === null || obj(google).source === 'google_search_console') && isStringsOrNull(places);
}

/** @param {unknown} value */
function isTrends(value) {
  const { data, note } = obj(value);
  if (data === null) return isString(note);
  return obj(data).source === 'google_trends_related' && Array.isArray(obj(data).lists) && note === null;
}

/** @param {unknown} value */
function isProgress(value) {
  const { runs, total, unreadable } = obj(value);
  return listOf((entry) => isString(entry.run_id))(runs) && Number.isSafeInteger(total) && Number.isSafeInteger(unreadable);
}

/**
 * One option: what was given, or `absent` when it was left out.
 *
 * Null counts as left out, except where `absent` is undefined (brandName, executiveSummary, logoDataUri): there null is
 * refused like any other wrong value.
 * @param {Record<string, unknown>} options
 * @param {string} name
 * @param {unknown} absent
 * @param {(value: unknown) => boolean} isValid
 * @param {string} wanted  What the option must be, for the error.
 * @returns {any}
 */
function option(options, name, absent, isValid, wanted) {
  const given = options[name];
  if (given === undefined || (given === null && absent !== undefined)) return absent;
  if (!isValid(given)) throw new TypeError(`${name} must be ${wanted}.`);
  return given;
}

/**
 * Check and normalize the options. Throws `InputError` for text of the caller's
 * that cannot be rendered faithfully (a recommendation without a title or
 * detail), so a caller mistake is never hidden in a report, and `TypeError` for
 * an option of the wrong type, which the tool never passes.
 * @param {Run} run
 * @param {object} options
 */
export function readOptions(run, options) {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) throw new TypeError('The report options must be an object.');
  const o = obj(options);
  const checked = {
    brand: text(option(o, 'brandName', undefined, isString, 'a string')).slice(0, 200),
    maxUrls: /** @type {number} */ (option(o, 'maxUrlsPerCheck', DEFAULT_MAX_URLS, isPositiveInteger, 'a positive integer')),
    summary: str(option(o, 'executiveSummary', undefined, isString, 'a string')).trim(),
    logo: /** @type {string|undefined} */ (option(o, 'logoDataUri', undefined, isLogo, 'a base64 data URI of a PNG, JPEG, WebP or SVG image')),
    recommendations: /** @type {unknown[]} */ (option(o, 'recommendations', [], Array.isArray, 'an array of {title, detail}')),
    search: /** @type {SearchEntry[]} */ (option(o, 'search', [], listOf((entry) => entry.data !== undefined && entry.match !== undefined), 'an array of {data, match}')),
    aiSearch: /** @type {import('../imports/ai-record.js').AiImport[]} */ (option(o, 'aiSearch', [], listOf((entry) => isString(entry.source) && Array.isArray(entry.dates)), 'an array of AI report imports')),
    links: /** @type {Parameters<typeof import('./links.js').viewLinks>[0]} */ (option(o, 'links', [], listOf((entry) => isString(obj(entry.data).source) && (entry.states === null || entry.states instanceof Map)), 'an array of {data, states}')),
    reviews: /** @type {{data: import('../imports/reviews-record.js').ReviewImport, declared: string[]|null}|null} */ (option(o, 'reviews', null, isReviews, '{data, declared} with a Play reviews import')),
    youtube: /** @type {import('../imports/youtube-record.js').YoutubeImport[]} */ (option(o, 'youtube', [], listOf((entry) => isString(entry.source) && Array.isArray(entry.rows)), 'an array of YouTube Studio imports')),
    social: /** @type {import('../imports/social-record.js').SocialImport|null} */ (option(o, 'social', null, (value) => obj(value).source === 'social_search_terms' && Array.isArray(obj(value).rows), 'an import of social search terms')),
    keywords: /** @type {Parameters<typeof import('./keywords.js').viewKeywords>[0]} */ (option(o, 'keywords', null, isKeywords, '{data, google, places} with a keyword research import')),
    trends: /** @type {Parameters<typeof import('./trends.js').viewTrends>[0]} */ (option(o, 'trends', null, isTrends, '{data, note} with a Google Trends import, or data null and a note')),
    reach: /** @type {import('../imports/reach-record.js').ReachImport[]} */ (option(o, 'reach', [], listOf((entry) => REACH.includes(String(entry.source))), 'an array of social reach imports')),
    logs: /** @type {import('../logs/record.js').LogImport|null} */ (option(o, 'logs', null, (value) => obj(value).source === 'server_logs' && Array.isArray(obj(value).bots), 'a log import')),
  };
  const comparison = /** @type {RunComparison|null} */ (o.comparison ?? null);
  if (comparison !== null && obj(comparison).run_id !== run.run_id) {
    throw new TypeError(`The comparison belongs to run ${String(obj(comparison).run_id)}, not to run ${run.run_id}.`);
  }
  const progress = /** @type {{runs: import('./progress.js').ProgressRun[], total: number, unreadable: number}|null} */ (option(o, 'progress', null, isProgress, '{runs, total, unreadable}'));
  const newest = progress?.runs.at(-1);
  if (newest !== undefined && newest.run_id !== run.run_id) throw new TypeError(`The progress history must end with run ${run.run_id}.`);
  return { ...checked, comparison, progress, recommendations: checked.recommendations.map(readRecommendation) };
}

/**
 * @param {unknown} item
 * @param {number} index
 */
function readRecommendation(item, index) {
  const entry = obj(item);
  const title = text(entry.title);
  const detail = str(entry.detail).trim();
  if (!title || !detail) throw new InputError(`recommendations[${index}] needs a non-empty title and detail.`);
  return { title, detail };
}
