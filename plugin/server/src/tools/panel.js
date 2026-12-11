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
    crawl: { pages_crawled: run.crawl.pages_crawled, html_pages: run.crawl.html_pages, truncated: run.crawl.truncated, max_pages: run.crawl.max_pages },
    modules: run.modules,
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
