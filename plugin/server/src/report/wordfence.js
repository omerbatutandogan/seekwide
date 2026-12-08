// The Wordfence Intelligence records and copyrights a saved run's findings show (security module), read from the
// untrusted run for the reports and for findings_query. Pure.

import { clip } from '../util/strings.js';
import { obj, str, text } from './values.js';

/** The checks whose findings show Wordfence Intelligence's records. */
export const WORDFENCE_CHECKS = new Set(['security.wordpress.core_vulnerable', 'security.wordpress.plugin_vulnerable', 'security.wordpress.theme_vulnerable']);

/** A record's page on wordfence.com, as `net/wordfence.js` builds it from the record's id; nothing else is linked. */
const RECORD_LINK = /^https:\/\/www\.wordfence\.com\/threat-intel\/vulnerabilities\/id\/[A-Za-z0-9%._~-]{1,300}$/;
/** The licences are reproduced whole, up to the length `net/wordfence.js` keeps. */
const LICENCE_MAX = 20_000;
const MAX_COPYRIGHTS = 20;

/**
 * @typedef {Object} WordfenceRecordView
 * @property {string} title
 * @property {string|null} cve
 * @property {string|null} cvss
 * @property {string} affected
 * @property {string} patched
 * @property {string} link   The record's page on wordfence.com.
 */

/**
 * @typedef {Object} WordfenceCopyrightView
 * @property {string} notice
 * @property {string|null} license
 * @property {string|null} license_url
 */

/** @param {unknown} value @returns {string|null} */
const optional = (value) => (text(value) === '' ? null : clip(text(value), 300));

/**
 * The records a finding of a Wordfence check lists, each with its link; a record without a valid link is left out, so
 * every record shown carries one. Empty for any other finding.
 * @param {unknown} finding
 * @returns {WordfenceRecordView[]}
 */
export function wordfenceRecords(finding) {
  const f = obj(finding);
  if (!WORDFENCE_CHECKS.has(str(f.check_id))) return [];
  const listed = obj(obj(f.evidence).observed).vulnerabilities;
  return (Array.isArray(listed) ? listed : []).slice(0, 10).map(obj)
    .filter((entry) => RECORD_LINK.test(str(entry.link)))
    .map((entry) => ({
      title: clip(text(entry.title, '(untitled)'), 500),
      cve: optional(entry.cve),
      cvss: optional(entry.cvss),
      affected: clip(text(entry.affected), 300),
      patched: clip(text(entry.patched), 300),
      link: str(entry.link),
    }));
}

/**
 * The distinct copyrights (notice, licence text and licence address) of the records the findings show, whole, at most
 * 20; empty when no finding of a Wordfence check is among them.
 * @param {unknown[]} findings
 * @returns {WordfenceCopyrightView[]}
 */
export function wordfenceCopyrights(findings) {
  /** @type {Map<string, WordfenceCopyrightView>} */
  const distinct = new Map();
  for (const finding of findings) {
    const f = obj(finding);
    if (!WORDFENCE_CHECKS.has(str(f.check_id))) continue;
    const copyright = obj(obj(f.evidence).observed).copyright;
    for (const entry of (Array.isArray(copyright) ? copyright : []).map(obj)) {
      const notice = clip(text(entry.notice), LICENCE_MAX);
      if (notice === '') continue;
      const license = text(entry.license) === '' ? null : clip(text(entry.license), LICENCE_MAX);
      const url = str(entry.license_url);
      const view = { notice, license, license_url: /^https:\/\/\S{1,2040}$/.test(url) ? url : null };
      distinct.set(JSON.stringify([view.notice, view.license, view.license_url]), view);
    }
  }
  return [...distinct.values()].slice(0, MAX_COPYRIGHTS);
}
