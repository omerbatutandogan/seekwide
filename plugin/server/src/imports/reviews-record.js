// The stored form of a Play reviews import (`.seekwide/imports/<source>.json`)
// and the check every reader applies to it: a `.seekwide/` folder can arrive
// with a repository, so a file of any other form is refused as damaged. The
// problem names the field, never its value.

/** @import { ReviewSource, ReviewTables } from './reviews-data.js' */

import { parseUrl } from '../util/url.js';
import { hasCounts, hasKeys, headProblem, isCount, isDate, isFilledList, isText } from './record.js';
import { MAX_APPS, REVIEW_SOURCES, UNANSWERED_KEPT } from './reviews-data.js';
import { parseDate } from './values.js';

export const REVIEW_IMPORT_SCHEMA_VERSION = 1;

/**
 * @typedef {ReviewTables & {
 *   schema_version: 1, source: ReviewSource, imported_at: string,
 *   file: {path: string, format: 'csv'|'zip'|'xlsx', bytes: number, sha256: string},
 * }} ReviewImport
 *   One import of Play Console's reviews report: one or more months, by app.
 */

const FORM = {
  sources: REVIEW_SOURCES, what: 'a reviews report', version: REVIEW_IMPORT_SCHEMA_VERSION,
  keys: ['schema_version', 'source', 'imported_at', 'file', 'apps', 'counts'],
};
const PACKAGE = /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/;
const LANGUAGE = /^[A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{2,8}){0,3}$/;
const VERSION_CODE = /^\d{1,12}$/;
const MONTH = /^(\d{4})-(\d{2})$/;
/** The most months one app can have: from 2008 to 2100. */
const MAX_MONTHS = 1200;

/** @param {unknown} value */
const isMonth = (value) => typeof value === 'string' && MONTH.test(value) && parseDate(`${value}-01`) === `${value}-01`;

/** @param {unknown} value */
function isLink(value) {
  if (value === null) return true;
  if (typeof value !== 'string' || value.length > 500) return false;
  const url = parseUrl(value);
  return url !== null && url.href === value && url.protocol === 'https:' && url.hostname === 'play.google.com' && url.username === '' && url.password === '' && url.port === '';
}

/** The reviews of 1 and 2 stars of a month. @param {Record<string, any>} month @returns {number} */
const lowRatings = (month) => month.stars[0] + month.stars[1];

/**
 * @param {any} months
 * @returns {string|null}
 */
function monthsProblem(months) {
  if (!isFilledList(months, MAX_MONTHS)) return 'apps has an entry without months';
  let last = '';
  for (const month of months) {
    if (!hasKeys(month, ['month', 'reviews', 'stars', 'replied']) || !isMonth(month.month) || month.month <= last) return 'months are not valid or not in order';
    if (!Array.isArray(month.stars) || month.stars.length !== 5 || !month.stars.every(isCount) || !isCount(month.reviews) || !isCount(month.replied)) return 'months has counts that are not valid';
    const sum = month.stars.reduce((/** @type {number} */ total, /** @type {number} */ count) => total + count, 0);
    if (month.reviews === 0 || sum !== month.reviews || month.replied > month.reviews) return 'months has counts that do not add up';
    last = month.month;
  }
  return null;
}

/**
 * @param {any} review  One review of 1 or 2 stars without a reply.
 * @returns {string|null}
 */
function reviewProblem(review) {
  if (!hasKeys(review, ['submitted', 'stars', 'language', 'version_code', 'link'])) return 'unanswered has a review with fields the plugin does not write';
  if (!isDate(review.submitted) || ![1, 2].includes(review.stars)) return 'unanswered has a review whose day or stars are not valid';
  if (!(review.language === null || (isText(review.language, 20) && LANGUAGE.test(review.language)))) return 'unanswered has a language that is not valid';
  if (!(review.version_code === null || (typeof review.version_code === 'string' && VERSION_CODE.test(review.version_code)))) return 'unanswered has a version code that is not valid';
  return isLink(review.link) ? null : 'unanswered has a link that is not a Play Console address';
}

/**
 * @param {Record<string, any>} app  An app whose months are valid.
 * @returns {string|null}
 */
function unansweredProblem({ months, unanswered, unanswered_total: total }) {
  if (!isCount(total) || total > months.reduce((/** @type {number} */ sum, /** @type {any} */ month) => sum + lowRatings(month), 0)) return 'unanswered_total is not valid';
  if (!Array.isArray(unanswered) || unanswered.length !== Math.min(total, UNANSWERED_KEPT)) return 'unanswered is not a list of the kept reviews';
  let last = null;
  for (const review of unanswered) {
    const problem = reviewProblem(review);
    if (problem !== null) return problem;
    if (!months.some((/** @type {{month: string}} */ { month }) => month === review.submitted.slice(0, 7))) return 'unanswered has a review in a month the import does not have';
    if (last !== null && (review.submitted > last.submitted || (review.submitted === last.submitted && review.stars < last.stars))) return 'unanswered is not in order';
    last = review;
  }
  return null;
}

/**
 * @param {unknown} value
 * @returns {string|null}
 */
function appProblem(value) {
  if (!hasKeys(value, ['package', 'months', 'unanswered', 'unanswered_total'])) return 'apps has an entry with fields the plugin does not write';
  const app = /** @type {Record<string, any>} */ (value);
  if (typeof app.package !== 'string' || app.package.length > 150 || !PACKAGE.test(app.package)) return 'apps has a package name that is not valid';
  return monthsProblem(app.months) ?? unansweredProblem(app);
}

/**
 * @param {unknown} value
 * @param {ReviewSource} source
 * @returns {string|null}
 */
export function reviewImportProblem(value, source) {
  const head = headProblem(value, source, FORM);
  if (head !== null) return head;
  const { apps, counts } = /** @type {Record<string, any>} */ (value);
  if (!isFilledList(apps, MAX_APPS)) return 'apps is not a list of apps';
  let last = '';
  let reviews = 0;
  for (const app of apps) {
    const problem = appProblem(app);
    if (problem !== null) return problem;
    if (app.package <= last) return 'apps are not in order or name a package twice';
    last = app.package;
    reviews += app.months.reduce((/** @type {number} */ total, /** @type {{reviews: number}} */ month) => total + month.reviews, 0);
  }
  if (!hasCounts(counts, ['tables', 'other_tables', 'reviews', 'duplicates', 'skipped_rows'])) return 'counts does not hold valid numbers';
  return counts.reviews === reviews && counts.other_tables < counts.tables ? null : 'counts does not match the apps';
}
