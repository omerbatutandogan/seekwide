// What the audit panel (`ui://seekwide/audit`) needs of a run, added to the
// structured result of audit_run, findings_query and runs_compare. The text
// result of those tools is unchanged; the structured result, with this
// summary under `panel`, is built only for a client that shows panels.

/** @import { Run } from '../types.js' */
/** @import { ToolDeps } from './index.js' */

import { stat } from 'node:fs/promises';
import { LIMITS, SEVERITIES } from '../config.js';
import { clip } from '../util/strings.js';
import { countBy } from './common.js';

/** @param {string} file */
async function isFile(file) {
  try {
    return (await stat(file)).isFile();
  } catch {
    return false;
  }
}

/** @param {unknown} value  A count from a saved run, or null when it is not one. */
function count(value) {
  return Number.isInteger(value) && /** @type {number} */ (value) >= 0 ? /** @type {number} */ (value) : null;
}

/** @param {unknown} value @param {number} max  A number from 0 to max, or null. */
function within(value, max) {
  return typeof value === 'number' && value >= 0 && value <= max ? value : null;
}

/**
 * A module's score as the panel shows it, built field by field: a saved run is
 * checked only for the score and the count, and its other fields reach the
 * structured result, which a host may pass to the model.
 * @param {unknown} value
 */
function panelModule(value) {
  const module = /** @type {Record<string, unknown>} */ (value !== null && typeof value === 'object' ? value : {});
  const counted = /** @type {Record<string, unknown>|null} */ (module.count !== null && typeof module.count === 'object' ? module.count : null);
  return {
    score: within(module.score, 100),
    // Only a score given as a count has one, as in the run.
    ...('count' in module ? { count: counted === null ? null : { passed: count(counted.passed), of: count(counted.of) } } : {}),
    coverage: within(module.coverage, 1),
    checks_total: count(module.checks_total),
    checks_run: count(module.checks_run),
    checks_skipped: count(module.checks_skipped),
    note: typeof module.note === 'string' ? clip(module.note, LIMITS.maxStringLength) : null,
  };
}

/** @type {WeakMap<object, Map<string, import('../types.js').CheckDef>>} */
const CHECK_INDEX = new WeakMap();

/** @param {ToolDeps} deps */
function checksById(deps) {
  let index = CHECK_INDEX.get(deps.checks);
  if (!index) {
    index = new Map(deps.checks.map((check) => [check.id, check]));
    CHECK_INDEX.set(deps.checks, index);
  }
  return index;
}

/**
 * The run as the panel shows it: where it came from, its scores and coverage,
 * its finding counts, the crawl to read pages from, and where report_render
 * writes the full report (and whether it has).
 * @param {ToolDeps} deps
 * @param {string} projectDir
 * @param {Run} run
 */
export async function panelRun(deps, projectDir, run) {
  const paths = deps.projectPaths(projectDir);
  const html = paths.reportFile(run.run_id, 'html');
  const markdown = paths.reportFile(run.run_id, 'md');
  const [htmlWritten, markdownWritten] = await Promise.all([isFile(html), isFile(markdown)]);
  return {
    run_id: run.run_id,
    project_dir: projectDir,
    created_at: run.created_at,
    start_url: clip(run.start_url, LIMITS.maxStringLength),
    job_id: run.crawl.id,
    crawl: {
      pages_crawled: count(run.crawl.pages_crawled),
      html_pages: count(run.crawl.html_pages),
      truncated: run.crawl.truncated === true,
      max_pages: count(run.crawl.max_pages),
    },
    modules: Object.fromEntries(Object.entries(run.modules ?? {}).map(([name, module]) => [name, panelModule(module)])),
    // The documentation each check rests on, from this version's own checks: a saved run can say anything in doc_ref.
    doc_refs: Object.fromEntries(
      [...new Set(run.findings.map((finding) => finding.check_id))].flatMap((id) => {
        const check = checksById(deps).get(id);
        return check ? [[id, check.doc_ref]] : [];
      }),
    ),
    findings_total: run.findings.length,
    by_severity: Object.fromEntries(SEVERITIES.map((severity) => [severity, run.findings.filter((finding) => finding.severity === severity).length])),
    by_module: countBy(run.findings, (finding) => finding.module),
    report: { html, html_written: htmlWritten, markdown, markdown_written: markdownWritten },
  };
}

/**
 * The structured result of a tool that links to the panel: its value, as in
 * the text, and the panel's data under `panel`.
 * @param {ToolDeps} deps
 * @param {'audit'|'findings'|'compare'} view  What the panel opens on.
 * @param {(value: Record<string, unknown>, args: Record<string, any>) => Promise<{projectDir: string, run: Run}>} source
 *   The run the result is about.
 * @returns {(value: Record<string, unknown>, args: Record<string, any>) => Promise<Record<string, unknown>>}
 */
export function panelResult(deps, view, source) {
  return async (value, args) => {
    const { projectDir, run } = await source(value, args);
    return { ...value, panel: { view, run: await panelRun(deps, projectDir, run) } };
  };
}
