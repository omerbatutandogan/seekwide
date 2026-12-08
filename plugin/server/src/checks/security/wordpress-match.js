// Matching a version against Wordfence Intelligence's records, as Wordfence's own scanner does. Pure.

/** @import { VersionRange, WordfenceFeed, WordfenceRecord, WordfenceSoftware } from '../../types.js' */

import { compareVersions } from '../../util/php-version.js';

/** The feed's wildcard: any version. */
export const ANY_VERSION = '*';

/**
 * Whether a range includes a version: above `from` (or equal, when inclusive) and below `to` (or equal, when
 * inclusive), with `*` open on its side. Versions compare as PHP's `version_compare` does, as in Wordfence CLI.
 * @param {VersionRange} range
 * @param {string} version
 * @returns {boolean}
 */
export function rangeIncludes(range, version) {
  const from = range.from === ANY_VERSION || compareVersions(range.from, version) < 0 || (range.from_inclusive && compareVersions(range.from, version) === 0);
  if (!from) return false;
  return range.to === ANY_VERSION || compareVersions(range.to, version) > 0 || (range.to_inclusive && compareVersions(range.to, version) === 0);
}

/**
 * How a range reads in evidence: ">= 1.0, < 2.3", "<= 6.4.2", "any version".
 * @param {VersionRange} range
 * @returns {string}
 */
export function rangeText(range) {
  const parts = [
    range.from === ANY_VERSION ? '' : `${range.from_inclusive ? '>=' : '>'} ${range.from}`,
    range.to === ANY_VERSION ? '' : `${range.to_inclusive ? '<=' : '<'} ${range.to}`,
  ].filter(Boolean);
  return parts.length === 0 ? 'any version' : parts.join(', ');
}

/**
 * @typedef {Object} Match
 * @property {WordfenceRecord} record
 * @property {WordfenceSoftware} software
 * @property {VersionRange} range   The first range that includes the version.
 */

/**
 * The records that list this version of the software as affected, in the feed's order; informational records are left out.
 * @param {WordfenceFeed} feed
 * @param {'core'|'plugin'|'theme'} type
 * @param {string} slug
 * @param {string} version
 * @returns {Match[]}
 */
export function vulnerabilitiesOf(feed, type, slug, version) {
  /** @type {Match[]} */
  const matches = [];
  for (const record of feed.index.get(`${type}:${slug}`) ?? []) {
    // Wordfence marks a record of "extremely limited or no real-world impact" as informational: never a finding.
    if (record.informational) continue;
    for (const software of record.software) {
      if (software.type !== type || software.slug !== slug) continue;
      const range = software.ranges.find((candidate) => rangeIncludes(candidate, version));
      if (range) {
        matches.push({ record, software, range });
        break;
      }
    }
  }
  return matches;
}

/** CVSS v3 ratings and the severities they become. */
const RATINGS = new Map([['critical', 'critical'], ['high', 'high'], ['medium', 'medium'], ['low', 'low'], ['none', 'low']]);

/**
 * The severity of a record from its CVSS rating, or from its score with the CVSS v3 bands when the rating is missing
 * (9.0 and up critical, 7.0 high, 4.0 medium, below low). Without either: medium.
 * @param {WordfenceRecord['cvss']} cvss
 * @returns {'critical'|'high'|'medium'|'low'}
 */
export function severityOfCvss(cvss) {
  const rated = typeof cvss?.rating === 'string' ? RATINGS.get(cvss.rating.toLowerCase()) : undefined;
  if (rated) return /** @type {'critical'|'high'|'medium'|'low'} */ (rated);
  const score = cvss?.score;
  if (typeof score !== 'number' || !Number.isFinite(score)) return 'medium';
  return score >= 9 ? 'critical' : score >= 7 ? 'high' : score >= 4 ? 'medium' : 'low';
}
