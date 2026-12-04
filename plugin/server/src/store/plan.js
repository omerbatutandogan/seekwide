// The work plan of a project: the findings the user chose to fix, with the status the user gives each one.
// `<project>/.seekwide/plan.json`. Whether a finding is gone is never stored here: it is measured from the runs
// (`measurePlan`), so a status the user gives and what an audit measured stay apart.

/** @import { Finding, Run } from '../types.js' */

import { SCHEMA_VERSION } from '../config.js';
import { clip, collapseWhitespace, stripHidden } from '../util/strings.js';
import { storeError } from './errors.js';
import { STORE_LIMITS, readStoreFile, toJsonFile, writeFileAtomic } from './fs-util.js';
import { assertStoreDirs, ensureProject, isValidRunId, projectPaths } from './project.js';
import { isIsoDate, isStoredUrl } from './run-validate.js';

/** What the user says about an item. `done` is their word; whether the finding is gone is measured. */
export const PLAN_STATUSES = Object.freeze(['todo', 'in_progress', 'done', 'skipped']);
/** What the runs say about an item: still found, gone from a run that could see it, not seen, or not audited since. */
export const MEASURED = Object.freeze(['open', 'closed', 'not_verified', 'not_rechecked']);
export const MAX_PLAN_ITEMS = 200;
export const MAX_NOTE = 500;
const MAX_TITLE = 200;
const FINDING_ID = /^[0-9a-f]{16}$/;
const CHECK_ID = /^[a-z0-9_]+(?:\.[a-z0-9_]+){1,4}$/;
const SEVERITIES = ['critical', 'high', 'medium', 'low', 'info'];
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const ITEM_FIELDS = ['finding_id', 'check_id', 'module', 'title', 'url', 'severity', 'impact', 'effort', 'added_run_id', 'added_at', 'status', 'status_at', 'note'];

/**
 * One finding the user chose to work on.
 * @typedef {Object} PlanItem
 * @property {string} finding_id    The finding's id: the same check, URL and selector in a later run have it too.
 * @property {string} check_id
 * @property {string} module
 * @property {string} title         The check's title, from the run.
 * @property {string|null} url      The finding's page; null for a site-level finding.
 * @property {'critical'|'high'|'medium'|'low'|'info'} severity
 * @property {1|2|3} impact
 * @property {1|2|3} effort
 * @property {string} added_run_id  The run the finding was taken from.
 * @property {string} added_at      ISO 8601.
 * @property {'todo'|'in_progress'|'done'|'skipped'} status  What the user says.
 * @property {string} status_at     ISO 8601: when the status was last set.
 * @property {string|null} note     The user's own words about it, at most 500 characters.
 */

/**
 * `<project>/.seekwide/plan.json`
 * @typedef {Object} Plan
 * @property {number} schema_version
 * @property {PlanItem[]} items     In the order they were added.
 * @property {string} updated_at    ISO 8601.
 */

/**
 * A note as stored: whitespace collapsed, hidden characters removed, at most `MAX_NOTE` characters; null for none.
 * @param {unknown} value
 * @returns {string|null|undefined}  undefined when the value is not a string or null.
 */
export function cleanNote(value) {
  if (value === null) return null;
  if (typeof value !== 'string') return undefined;
  const cleaned = collapseWhitespace(stripHidden(value).replace(/\s+/g, ' '));
  return cleaned === '' ? null : clip(cleaned, MAX_NOTE);
}

/**
 * The plan item for a finding of a saved run.
 * @param {Finding} finding
 * @param {string} runId
 * @param {string} now  ISO 8601.
 * @returns {PlanItem}
 */
export function itemFromFinding(finding, runId, now) {
  return {
    finding_id: finding.id,
    check_id: finding.check_id,
    module: finding.module,
    title: clip(collapseWhitespace(stripHidden(finding.title)), MAX_TITLE),
    url: finding.url,
    severity: finding.severity,
    impact: finding.impact,
    effort: finding.effort,
    added_run_id: runId,
    added_at: now,
    status: 'todo',
    status_at: now,
    note: null,
  };
}

/**
 * The first field of a stored item that does not have the form this module writes, or null.
 * @param {unknown} item
 * @returns {string|null}
 */
function itemProblem(item) {
  if (item === null || typeof item !== 'object' || Array.isArray(item)) return '';
  const entry = /** @type {Record<string, unknown>} */ (item);
  const unknown = Object.keys(entry).find((key) => !ITEM_FIELDS.includes(key));
  if (unknown !== undefined) return 'an unknown field';
  if (typeof entry.finding_id !== 'string' || !FINDING_ID.test(entry.finding_id)) return 'finding_id';
  if (typeof entry.check_id !== 'string' || entry.check_id.length > 100 || !CHECK_ID.test(entry.check_id)) return 'check_id';
  if (typeof entry.module !== 'string' || entry.module !== entry.check_id.split('.', 1)[0]) return 'module';
  if (typeof entry.title !== 'string' || entry.title === '' || entry.title.length > MAX_TITLE || CONTROL_CHARS.test(entry.title)) return 'title';
  if (entry.url !== null && !isStoredUrl(entry.url)) return 'url';
  if (!SEVERITIES.includes(/** @type {string} */ (entry.severity))) return 'severity';
  if (![1, 2, 3].includes(/** @type {number} */ (entry.impact))) return 'impact';
  if (![1, 2, 3].includes(/** @type {number} */ (entry.effort))) return 'effort';
  if (typeof entry.added_run_id !== 'string' || !isValidRunId(entry.added_run_id)) return 'added_run_id';
  if (!isIsoDate(entry.added_at)) return 'added_at';
  if (!PLAN_STATUSES.includes(/** @type {string} */ (entry.status))) return 'status';
  if (!isIsoDate(entry.status_at)) return 'status_at';
  if (entry.note !== null && (typeof entry.note !== 'string' || cleanNote(entry.note) !== entry.note)) return 'note';
  return null;
}

/**
 * The first part of a plan that does not have the form this module writes, as a dotted field name, or null.
 * @param {unknown} plan
 * @returns {string|null}
 */
export function planProblem(plan) {
  if (plan === null || typeof plan !== 'object' || Array.isArray(plan)) return 'plan';
  const value = /** @type {Record<string, unknown>} */ (plan);
  if (value.schema_version !== SCHEMA_VERSION) return 'schema_version';
  if (!isIsoDate(value.updated_at)) return 'updated_at';
  if (!Array.isArray(value.items) || value.items.length > MAX_PLAN_ITEMS) return 'items';
  const seen = new Set();
  for (const [index, item] of value.items.entries()) {
    const problem = itemProblem(item);
    if (problem !== null) return problem === '' ? `items[${index}]` : `items[${index}].${problem}`;
    const id = /** @type {PlanItem} */ (item).finding_id;
    if (seen.has(id)) return `items[${index}].finding_id`;
    seen.add(id);
  }
  return null;
}

/**
 * The saved plan, or null when none was saved. A file that does not have the form this module writes is refused with
 * `PLAN_CORRUPT`, naming the field and never its value: the file can come with a repository someone else wrote.
 * @param {string} projectDir
 * @returns {Promise<Plan|null>}
 */
export async function readPlan(projectDir) {
  const paths = projectPaths(projectDir);
  await assertStoreDirs(paths);
  let text;
  try {
    text = await readStoreFile(paths.plan, STORE_LIMITS.planBytes, paths.projectDir);
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return null;
    throw error;
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw storeError('PLAN_CORRUPT', `The saved work plan (${paths.plan}) is not valid JSON.`);
  }
  const problem = planProblem(parsed);
  if (problem !== null) throw storeError('PLAN_CORRUPT', `The saved work plan (${paths.plan}) is not valid: ${problem} does not have the form Seekwide writes.`);
  return /** @type {Plan} */ (parsed);
}

/**
 * Save the plan, replacing the earlier one. A plan that does not have the stored form is refused with `PLAN_INVALID`
 * and nothing is written.
 * @param {string} projectDir
 * @param {PlanItem[]} items
 * @param {Date} now
 * @returns {Promise<Plan>}
 */
export async function writePlan(projectDir, items, now) {
  const plan = { schema_version: SCHEMA_VERSION, items, updated_at: now.toISOString() };
  const problem = planProblem(plan);
  if (problem !== null) throw storeError('PLAN_INVALID', `The work plan was not saved: ${problem} does not have the form Seekwide writes.`);
  const paths = await ensureProject(projectDir);
  await writeFileAtomic(paths.plan, toJsonFile(plan));
  return plan;
}

/**
 * What the runs say about each item: the newest run, if it is newer than the run the item came from, is compared with
 * it. `open`: the finding is in it. `closed`: it is not, the check ran, and the crawl was neither blocked nor cut short.
 * `not_verified`: it is not, but the check did not run or the crawl did not cover the whole site (`reason` says which).
 * `not_rechecked`: no run is newer than the item's. Pure.
 * @param {PlanItem[]} items
 * @param {Run|null} latest  The newest saved run.
 * @param {string[]} order   Every saved run id, oldest first.
 * @returns {{finding_id: string, measured: string, run_id: string|null, reason: string|null}[]}
 */
export function measurePlan(items, latest, order) {
  const present = new Set(latest?.findings.map((finding) => finding.id) ?? []);
  const ran = new Set(latest?.checks.filter((check) => check.status === 'run').map((check) => check.id) ?? []);
  const latestIndex = latest === null ? -1 : order.indexOf(latest.run_id);
  return items.map((item) => {
    const base = { finding_id: item.finding_id, run_id: latest?.run_id ?? null };
    const addedIndex = order.indexOf(item.added_run_id);
    if (latest === null || latestIndex <= addedIndex) return { ...base, measured: 'not_rechecked', reason: null };
    if (present.has(item.finding_id)) return { ...base, measured: 'open', reason: null };
    if (!ran.has(item.check_id)) return { ...base, measured: 'not_verified', reason: 'The check did not run in the newest audit.' };
    if (latest.crawl.blocked) return { ...base, measured: 'not_verified', reason: 'The newest audit\'s crawl was blocked.' };
    if (latest.crawl.truncated) return { ...base, measured: 'not_verified', reason: 'The newest audit\'s crawl stopped at its limit, so the page may not have been read.' };
    return { ...base, measured: 'closed', reason: null };
  });
}
