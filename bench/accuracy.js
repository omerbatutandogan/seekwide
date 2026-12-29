// Runs the labelled cases (cases/FORMAT.md) and counts the labels the audit
// gets wrong. Each case is served from a local server, crawled with the real
// crawler without its waits, and given to every check.
//
// Usage: node bench/accuracy.js [--cases <folder>] [--only <case id>] [--json]
//
// The plain output explains every wrong expectation. Wrong expectations are the
// measurement, not an error; the exit code is 1 only when a case is BROKEN,
// which means that it cannot be judged: it does not load, its crawl does not
// reach the end, or it labels a page that was not crawled.

import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { buildContext, runChecks } from '../plugin/server/src/checks/engine.js';
import { allChecks } from '../plugin/server/src/checks/registry.js';
import { createCrawlManager } from '../plugin/server/src/crawl/manager.js';
import { startServer } from './server.js';

/** @import { AuditResult, CheckStat, CrawlResult, Finding } from '../plugin/server/src/types.js' */

/**
 * @typedef {Object} Label
 * @property {string} check
 * @property {string|null} path
 * @property {'fail'|'quiet'} result
 * @property {string} [match]
 * @property {boolean} [page]
 * @property {string} why
 */
/** @typedef {{id: string, about: string, source: string[], routes: Record<string, import('./server.js').Route>, maxPages?: number, expect: Label[]}} Case */
/** @typedef {{key: string, right: boolean, id: string, label: Label, note: string}} Verdict  `note` is what the audit said, for a wrong one. */

const AT_ONCE = 8;
const CRAWL_TIMEOUT_MS = 60_000;
/** What a case never offers (FORMAT.md, "Limits"). A check that needs one of these cannot be labelled: it says nothing, whatever it would do. */
const NEVER_IN_A_CASE = new Set([
  'live_site', 'outbound', 'image_files', 'social_images', 'app_files', 'llms_txt', 'lab_data', 'field_data', 'lab_audits',
  'wordpress_feed', 'page_targets', 'search_queries', 'page_queries', 'keyword_research',
]);

const checks = allChecks();
const checksById = new Map(checks.map((check) => [check.id, check]));

/** The name of an expectation in lists of right and wrong ones. @param {string} id @param {Label} label */
const keyOf = (id, label) => `${id} ${label.check} ${label.path ?? '(site)'} ${label.result}${label.match === undefined ? '' : ` ~ ${label.match}`}`;

/**
 * What is wrong with a case as it is written, or null.
 * @param {any} definition @param {string} id  The name of its file.
 * @returns {string|null}
 */
function mistakeIn(definition, id) {
  if (definition?.id !== id) return `its id is ${JSON.stringify(definition?.id)}, not the name of its file`;
  if (definition.routes === null || typeof definition.routes !== 'object') return 'it has no routes';
  if (!Array.isArray(definition.expect) || definition.expect.length === 0) return 'it expects nothing';
  const seen = new Set();
  for (const label of definition.expect) {
    const about = `the expectation ${JSON.stringify(label)}`;
    const check = checksById.get(label.check);
    if (check === undefined) return `${about} names a check that does not exist`;
    const missing = check.requires.filter((capability) => NEVER_IN_A_CASE.has(capability));
    if (missing.length > 0) return `${about} is about a check that cannot run in a case: it needs ${missing.join(' and ')}`;
    if (label.path !== null && !String(label.path).startsWith('/')) return `${about} needs a path that starts with "/", or null`;
    if (label.result !== 'fail' && label.result !== 'quiet') return `${about} needs the result "fail" or "quiet"`;
    if (typeof label.why !== 'string' || label.why === '') return `${about} does not say why`;
    const place = `${label.check} ${label.path} ${label.match}`;
    if (seen.has(place)) return `${about} is the second one for the same check, path and match`;
    seen.add(place);
  }
  return null;
}

/** The text a label's `match` is looked for in: the values of the finding's selector, evidence and related URLs. @param {Finding} finding @param {string} origin */
function textOf(finding, origin) {
  /** @type {string[]} */
  const values = [];
  const collect = (/** @type {unknown} */ value) => {
    if (value !== null && typeof value === 'object') Object.values(value).forEach(collect);
    else if (value !== null && value !== undefined) values.push(String(value));
  };
  collect([finding.selector, finding.evidence, finding.related_urls]);
  return values.join('\n').replaceAll(origin, '{origin}');
}

/**
 * Crawl a case's site and audit it.
 * @param {Case} definition @param {string} origin @param {string} dataDir
 * @returns {Promise<{crawl: CrawlResult, audit: AuditResult}>}
 */
async function auditCase({ maxPages = 30 }, origin, dataDir) {
  const manager = createCrawlManager({ dataDir, sleep: async () => {} });
  const { id } = await manager.start({ url: `${origin}/`, maxPages, allowLoopback: true });
  const job = await manager.wait(id, CRAWL_TIMEOUT_MS);
  const crawl = await manager.result(id);
  if (job?.status !== 'done' || crawl === null || crawl.truncated) {
    throw new Error(`its crawl did not reach the end: ${JSON.stringify({ status: job?.status, error: job?.error, blocked: job?.blocked, truncated: crawl?.truncated, pages: crawl?.pages.length })}`);
  }
  return { crawl, audit: runChecks(checks, buildContext(crawl), { detectedAt: '2026-12-01T09:00:00.000Z' }) };
}

/**
 * Compare one label with the audit.
 * @param {string} id @param {Label} label @param {AuditResult} audit @param {string} origin
 * @returns {Verdict}
 */
function judge(id, label, audit, origin) {
  const url = label.path === null ? null : new URL(origin + label.path).href;
  const ofCheck = audit.findings.filter((finding) => finding.check_id === label.check);
  const here = ofCheck.filter((finding) => (finding.url === null ? null : new URL(finding.url).href) === url);
  const reported = here.some((finding) => label.match === undefined || textOf(finding, origin).includes(label.match));
  const { status, skip_reason: reason } = /** @type {CheckStat} */ (audit.checks.find((check) => check.id === label.check));
  const elsewhere = [...new Set(ofCheck.filter((finding) => !here.includes(finding)).map((finding) => finding.url ?? '(site)'))];
  const note = [
    status === 'run' ? `the check reports ${here.length === 0 ? 'nothing' : here.length} there` : `the check did not run: ${reason}`,
    ...here.map((finding) => JSON.stringify({ selector: finding.selector, line: finding.line, ...finding.evidence, ...(finding.related_urls.length > 0 ? { related_urls: finding.related_urls } : {}) })),
    ...(elsewhere.length > 0 ? [`elsewhere in this case it reports ${elsewhere.join(', ')}`] : []),
  ].join('\n').replaceAll(origin, '{origin}');
  // A check that crashed has judged nothing, so not even "quiet" is right.
  return { key: keyOf(id, label), right: status !== 'error' && reported === (label.result === 'fail'), id, label, note };
}

/**
 * Serve, crawl, audit and judge one case. Rejects when it cannot be judged.
 * @param {string} file @param {string} dataDir
 * @returns {Promise<Verdict[]>}
 */
async function runCase(file, dataDir) {
  const id = path.basename(file, '.js');
  const { default: definition } = await import(pathToFileURL(file).href);
  const mistake = mistakeIn(definition, id);
  if (mistake !== null) throw new Error(mistake);
  const server = await startServer(definition.routes);
  try {
    const { crawl, audit } = await auditCase(definition, server.origin, path.join(dataDir, id));
    const crawled = new Set(crawl.pages.map((page) => new URL(page.url).href));
    const absent = definition.expect.find((/** @type {Label} */ label) => label.path !== null && label.page !== false && !crawled.has(new URL(server.origin + label.path).href));
    if (absent !== undefined) throw new Error(`it labels ${absent.path}, which was not crawled (crawled: ${[...crawled].map((url) => url.replace(server.origin, '')).join(' ')})`);
    return definition.expect.map((/** @type {Label} */ label) => judge(id, label, audit, server.origin));
  } finally {
    await server.close();
  }
}

/**
 * @param {string} folder  Holds `<module>/<id>.js`.
 * @param {string} [only]  The id of the one case to run.
 */
async function runCases(folder, only) {
  const files = (await readdir(folder, { recursive: true }))
    .filter((file) => file.split(path.sep).length === 2 && file.endsWith('.js') && (only === undefined || path.basename(file, '.js') === only))
    .sort().map((file) => path.join(folder, file));
  if (files.length === 0) throw new Error(only === undefined ? `There are no cases in ${folder}.` : `There is no case "${only}" in ${folder}.`);
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'seekwide-cases-'));
  /** @type {string[]} */
  const broken = [];
  /** @type {Verdict[][]} */
  const verdicts = files.map(() => []);
  const names = files.map((file) => path.basename(file, '.js'));
  let next = 0;
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (next < files.length) {
      const i = next++;
      try {
        if (names.indexOf(names[i]) !== i) throw new Error('another module has a case of this name');
        verdicts[i] = await runCase(files[i], dataDir);
      } catch (error) {
        broken.push(`case ${names[i]} is BROKEN: ${/** @type {Error} */ (error).message}`);
      }
    }
  }));
  await rm(dataDir, { recursive: true, force: true });
  return { cases: files.length, verdicts: verdicts.flat(), broken };
}

const { values: options } = parseArgs({ options: { cases: { type: 'string', default: path.join(import.meta.dirname, 'cases') }, only: { type: 'string' }, json: { type: 'boolean', default: false } } });
const { cases, verdicts, broken } = await runCases(path.resolve(options.cases), options.only);
const wrong = verdicts.filter((verdict) => !verdict.right);

if (options.json) {
  process.stdout.write(`${JSON.stringify({ cases, expectations: verdicts.length, wrong: wrong.length, right: verdicts.filter((verdict) => verdict.right).map((verdict) => verdict.key), problems: broken })}\n`);
} else {
  for (const { id, label, note } of wrong) {
    process.stdout.write(`WRONG ${id}: ${label.check} at ${label.path ?? '(site)'}\n  expected ${label.result}${label.match === undefined ? '' : ` with the text ${JSON.stringify(label.match)}`}: ${label.why}\n  ${note.replaceAll('\n', '\n    ')}\n`);
  }
  for (const problem of broken) process.stdout.write(`${problem}\n`);
  process.stdout.write(`${cases} cases, ${verdicts.length} expectations: ${wrong.length} wrong${broken.length > 0 ? `, and ${broken.length} cases BROKEN` : ''}\n`);
}
if (broken.length > 0) process.exitCode = 1;
