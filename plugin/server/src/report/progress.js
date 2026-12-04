// The report's section on progress over time: the scores and the number of
// findings of the saved audits of the same site, oldest first, up to the run
// being rendered. Built from saved runs only, so the same runs always give the
// same table. It changes no check, finding or score.

/** @import { Run } from '../types.js' */

import { entryFromRun } from '../store/run-index.js';
import { clip } from '../util/strings.js';
import { moduleLabel } from './facts.js';
import { orderModules } from './scope.js';
import { num, obj, str, text } from './values.js';

/** Audits shown in the section, the newest ones, the rendered run included. */
export const MAX_PROGRESS_RUNS = 10;

export const PROGRESS_NOTE =
  'Scores and findings of the saved audits of this site, oldest first, as each audit measured them. n/a: the module did not run in that audit, or had nothing to score.';

/**
 * What the section needs from one saved run.
 * @typedef {Object} ProgressRun
 * @property {string} run_id
 * @property {string} created_at
 * @property {string} start_url
 * @property {string} rules_version
 * @property {number} max_pages
 * @property {Record<string, number|null>} scores
 * @property {Record<string, {passed: number, of: number}>} [counts]
 * @property {number} findings
 */

/**
 * @typedef {Object} ProgressView
 * @property {string} note
 * @property {string[]} columns  Module labels, in the report's module order.
 * @property {{runId: string, date: string, current: boolean, findings: string, cells: string[]}[]} rows  Oldest first.
 * @property {string[]} notes    Where the audits differ in ways that change the numbers, not only the site.
 */

/**
 * @param {Run} run
 * @returns {ProgressRun}
 */
export function progressRun(run) {
  const entry = entryFromRun(run);
  return { ...entry, rules_version: str(run.rules_version), max_pages: num(obj(run.crawl).max_pages) };
}

/**
 * The host of a start URL, or the URL itself when it does not parse.
 * @param {string} url
 */
export function siteOf(url) {
  try {
    return new URL(url).host || url;
  } catch {
    return url;
  }
}

/**
 * @param {string} iso
 */
const day = (iso) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : clip(iso, 40));

/**
 * @param {ProgressRun} entry
 * @param {string} name
 */
function cell(entry, name) {
  const count = obj(entry.counts)[name];
  const { passed, of } = obj(count);
  if (Number.isSafeInteger(passed) && Number.isSafeInteger(of) && num(passed) <= num(of)) return `${passed} of ${of}`;
  const score = obj(entry.scores)[name];
  return typeof score === 'number' && Number.isFinite(score) ? String(Math.round(score)) : 'n/a';
}

/**
 * The progress section, or null when fewer than two audits of the site are given.
 * `history` holds the saved runs of the rendered run's site, oldest first, the
 * rendered run last; `total` is how many such runs are saved, and `unreadable`
 * how many of the newest could not be read and were left out.
 * @param {ProgressRun[]} history
 * @param {{total: number, unreadable: number}} counts
 * @returns {ProgressView|null}
 */
export function viewProgress(history, counts) {
  if (history.length < 2) return null;
  const current = history[history.length - 1];
  const modules = orderModules(Object.keys(obj(current.scores)));
  const rows = history.map((entry, index) => ({
    runId: entry.run_id,
    date: day(entry.created_at),
    current: index === history.length - 1,
    findings: String(num(entry.findings)),
    cells: modules.map((name) => cell(entry, name)),
  }));
  /** @type {string[]} */
  const notes = [];
  for (let i = 1; i < history.length; i++) {
    const before = history[i - 1];
    const after = history[i];
    if (before.rules_version !== after.rules_version) {
      notes.push(`The rule set changed from ${text(before.rules_version, 'unknown')} to ${text(after.rules_version, 'unknown')} at run ${after.run_id}, so some changes from that run on come from changed checks, not from changes to the site.`);
    }
  }
  const budgets = [...new Set(history.map((entry) => num(entry.max_pages)))];
  if (budgets.length > 1) {
    notes.push(`The page budget was not the same in every audit (${budgets.sort((a, b) => a - b).join(', ')} pages), so the audits may have looked at different pages.`);
  }
  const starts = history.filter((entry) => entry.start_url !== current.start_url).map((entry) => entry.run_id);
  if (starts.length > 0) {
    notes.push(`${starts.length === 1 ? 'Run' : 'Runs'} ${starts.join(', ')} started from another URL than ${clip(current.start_url, 300)}, so ${starts.length === 1 ? 'it' : 'they'} may describe another section of the site.`);
  }
  const shown = history.length;
  const left = counts.total - shown - counts.unreadable;
  if (left > 0) notes.push(`${left} older ${left === 1 ? 'audit' : 'audits'} of this site ${left === 1 ? 'is' : 'are'} not shown.`);
  if (counts.unreadable > 0) notes.push(`${counts.unreadable} saved ${counts.unreadable === 1 ? 'run' : 'runs'} could not be read and ${counts.unreadable === 1 ? 'is' : 'are'} left out.`);
  return { note: PROGRESS_NOTE, columns: modules.map(moduleLabel), rows, notes };
}
