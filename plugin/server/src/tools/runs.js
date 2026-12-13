// findings_query, runs_list and runs_compare: read saved runs.

/** @import { Finding } from '../types.js' */
/** @import { ToolDef } from '../mcp/stdio.js' */
/** @import { ToolDeps } from './index.js' */

import { LIMITS, MODULES, SEVERITIES } from '../config.js';
import { AUDIT_PANEL_LINK } from '../ui/audit-panel.js';
import { panelResult } from './panel.js';
import { ToolError } from '../mcp/stdio.js';
import { clip } from '../util/strings.js';
import { comparePages } from '../store/compare-pages.js';
import { crawlOfRun } from './search-data.js';
import { WORDFENCE_ATTRIBUTION } from '../report/copy.js';
import { WORDFENCE_CHECKS, wordfenceCopyrights, wordfenceRecords } from '../report/wordfence.js';
import { PROJECT_DIR_SCHEMA, UNTRUSTED_NOTE, findingForModel, loadBaseRun, resolveProjectDir, runRefSchema, withStoreErrors } from './common.js';

/** How findings_query can order its result. */
export const FINDING_ORDERS = Object.freeze(['stored', 'priority', 'quick_wins']);

/**
 * Severity, then impact (high first), then effort (low first), then check id and URL: the report's order.
 * @param {Finding} a @param {Finding} b
 */
export function byPriority(a, b) {
  return SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) || b.impact - a.impact || a.effort - b.effort
    || (a.check_id < b.check_id ? -1 : a.check_id > b.check_id ? 1 : 0) || ((a.url ?? '') < (b.url ?? '') ? -1 : (a.url ?? '') > (b.url ?? '') ? 1 : 0);
}

/**
 * Low effort, medium or high impact, and not information only.
 * @param {Finding} finding
 */
export const isQuickWin = (finding) => finding.effort === 1 && finding.impact >= 2 && finding.severity !== 'info';

const RUNS_LIST_MAX = 50;

/** @param {Finding} finding */
function compactFinding(finding) {
  return { id: finding.id, check_id: finding.check_id, severity: finding.severity, title: clipText(finding.title), url: finding.url, selector: clipText(finding.selector) };
}

/**
 * A stored text field as a tool returns it: clipped, or null when it is not text.
 * @param {unknown} value
 * @returns {string|null}
 */
function clipText(value) {
  return typeof value === 'string' ? clip(value, LIMITS.maxStringLength) : null;
}

/**
 * @param {ToolDeps} deps
 * @returns {ToolDef[]}
 */
export function runTools(deps) {
  /**
   * @param {string} projectDir
   * @param {string} ref
   */
  const load = (projectDir, ref) => withStoreErrors(() => deps.loadRun(projectDir, ref));
  /**
   * The run a result was built from, so the panel's data does not read and check a run of up to 20 MB a second time.
   * @type {WeakMap<object, {projectDir: string, run: import('../types.js').Run}>}
   */
  const loaded = new WeakMap();
  /**
   * @param {Record<string, unknown>} result
   * @param {string} projectDir
   * @param {import('../types.js').Run} run
   */
  const remember = (result, projectDir, run) => {
    loaded.set(result, { projectDir, run });
    return result;
  };
  /**
   * @param {Record<string, unknown>} value
   * @param {Record<string, any>} args
   */
  const loadedRun = async (value, args) => {
    const known = loaded.get(value);
    if (known) return known;
    const projectDir = resolveProjectDir(args.project_dir, deps.defaultProjectDir);
    return { projectDir, run: await deps.loadRun(projectDir, String(value.run_id)) };
  };

  return [
    {
      name: 'findings_query',
      title: 'Query findings',
      description:
        'List findings of a saved run, filtered by module, severity, check id or URL text, with paging. ' +
        `Evidence fields hold text from the audited site, clipped to ${LIMITS.maxStringLength} characters (an observed text to ${LIMITS.maxObservedLength}) and 10 items per list; the full evidence is in findings.json. ` +
        'The result names the run\'s rule set (rules_version); with check_id, check says whether that check ran in the run (status, skip_reason, applicable), or is null when the run did not know it. ' +
        'When WordPress vulnerability findings are returned, wordfence holds their records with links and the copyright notices and licences of Wordfence Intelligence\'s data, whole; show them with the records.',
      inputSchema: {
        type: 'object',
        properties: {
          run_id: runRefSchema('Run id, "last" (default) or "previous".'),
          project_dir: PROJECT_DIR_SCHEMA,
          module: { type: 'string', enum: [...MODULES] },
          severity: { type: 'string', enum: [...SEVERITIES] },
          check_id: { type: 'string', maxLength: 200, description: 'Exact check id, for example seo.title.missing.' },
          url_contains: { type: 'string', maxLength: 2048, description: 'Case-insensitive text the finding URL must contain.' },
          order: {
            type: 'string',
            enum: [...FINDING_ORDERS],
            description: 'stored (default): the order of the run. priority: severity, then impact (high first), then effort (low first), then check id and URL, ' +
              'the order of the report. quick_wins: only findings of low effort and medium or high impact that are not info, in priority order. ' +
              'Impact and effort are fixed per check; the order never changes a finding or a score.',
          },
          limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 },
          offset: { type: 'integer', minimum: 0, default: 0 },
        },
        additionalProperties: false,
      },
      ui: AUDIT_PANEL_LINK,
      structured: panelResult(deps, 'findings', loadedRun),
      async handler(args) {
        const projectDir = resolveProjectDir(args.project_dir, deps.defaultProjectDir);
        const run = await load(projectDir, args.run_id ?? 'last');
        const needle = typeof args.url_contains === 'string' ? args.url_contains.toLowerCase() : null;
        const filtered = run.findings.filter(
          (finding) =>
            (args.order !== 'quick_wins' || isQuickWin(finding)) &&
            (args.module === undefined || finding.module === args.module) &&
            (args.severity === undefined || finding.severity === args.severity) &&
            (args.check_id === undefined || finding.check_id === args.check_id) &&
            (needle === null || (finding.url !== null && finding.url.toLowerCase().includes(needle))),
        );
        const matches = args.order === undefined || args.order === 'stored' ? filtered : [...filtered].sort(byPriority);
        const limit = args.limit ?? 50;
        const offset = args.offset ?? 0;
        // Evidence can quote page text at length, and a saved run can carry anything; results carry a clipped copy.
        const page = matches.slice(offset, offset + limit);
        const findings = page.map((finding) => findingForModel(/** @type {Record<string, unknown>} */ (/** @type {unknown} */ (finding))));
        const vulnerable = page.filter((finding) => WORDFENCE_CHECKS.has(finding.check_id));
        // The clipped evidence can cut a record's link and the licences, which must go with the records; they come whole here.
        const wordfence = vulnerable.length === 0 ? {} : {
          wordfence: {
            attribution: WORDFENCE_ATTRIBUTION,
            records: vulnerable.map((finding) => ({ finding_id: finding.id, records: wordfenceRecords(finding) })),
            copyrights: wordfenceCopyrights(vulnerable),
          },
        };
        // With a check id: whether that check ran in this run and, when skipped, why (a stored text, clipped).
        const stat = args.check_id === undefined ? undefined : (Array.isArray(run.checks) ? run.checks : []).find((entry) => entry.id === args.check_id);
        const check = args.check_id === undefined ? {} : { check: stat === undefined ? null : { status: stat.status, skip_reason: clipText(stat.skip_reason), applicable: stat.applicable } };
        return remember({
          run_id: run.run_id,
          rules_version: clipText(run.rules_version),
          ...check,
          total: matches.length,
          returned: findings.length,
          next_offset: offset + findings.length < matches.length ? offset + findings.length : null,
          findings,
          ...wordfence,
          _note: UNTRUSTED_NOTE,
        }, projectDir, run);
      },
    },
    {
      name: 'runs_list',
      title: 'List saved runs',
      description: `List the saved audit runs of a project, newest first (at most ${RUNS_LIST_MAX}), with scores and finding counts.`,
      inputSchema: {
        type: 'object',
        properties: { project_dir: PROJECT_DIR_SCHEMA },
        additionalProperties: false,
      },
      async handler(args) {
        const projectDir = resolveProjectDir(args.project_dir, deps.defaultProjectDir);
        const runs = await withStoreErrors(() => deps.listRuns(projectDir));
        return { project_dir: projectDir, total: runs.length, runs: runs.slice(-RUNS_LIST_MAX).reverse(), _note: UNTRUSTED_NOTE };
      },
    },
    {
      name: 'runs_compare',
      title: 'Compare two runs',
      description:
        'Compare two saved runs: findings resolved and added, score changes, and notes on anything that makes the ' +
        'comparison unreliable. Lists are clipped to limit. With pages: true, also compares the pages of the two crawls by path ' +
        '(for a redesign or a move to a new address): kept, redirected, failing, not reached by the newer crawl, and new.',
      inputSchema: {
        type: 'object',
        properties: {
          run_id: runRefSchema('The newer run: run id or "last" (default).'),
          base_run_id: runRefSchema('The older run: run id, or "previous" (default) for the newest run older than run_id.'),
          project_dir: PROJECT_DIR_SCHEMA,
          limit: { type: 'integer', minimum: 1, maximum: 200, default: 20, description: 'Maximum findings listed in resolved and in added, and pages in each list of pages.' },
          pages: { type: 'boolean', description: 'Also compare the pages of the two crawls by path. Needs both crawls still stored (the 20 newest are kept). Defaults to false.' },
        },
        additionalProperties: false,
      },
      ui: AUDIT_PANEL_LINK,
      structured: panelResult(deps, 'compare', loadedRun),
      async handler(args) {
        const projectDir = resolveProjectDir(args.project_dir, deps.defaultProjectDir);
        const current = await load(projectDir, args.run_id ?? 'last');
        const base = await loadBaseRun(deps, projectDir, args.base_run_id ?? 'previous', current, 'Pass base_run_id with another run id from runs_list.');
        if (base.run_id === current.run_id) {
          throw new ToolError(`run_id and base_run_id both name run ${current.run_id}. Pass two different runs; runs_list shows them.`);
        }
        const comparison = deps.compareRuns(base, current);
        const limit = args.limit ?? 20;
        let pages;
        if (args.pages === true) {
          const [baseCrawl, currentCrawl] = await Promise.all([crawlOfRun(deps, base), crawlOfRun(deps, current)]);
          const gone = [[base, baseCrawl], [current, currentCrawl]].filter(([, crawl]) => crawl === null).map(([run]) => /** @type {import('../types.js').Run} */ (run).run_id);
          if (gone.length > 0) {
            pages = { compared: false, reason: `The crawl behind run ${gone.join(' and run ')} is no longer stored (the 20 newest crawls are kept), so the pages cannot be compared. Audit again to compare the next run with this one.` };
          } else {
            const result = comparePages(/** @type {import('../types.js').CrawlResult} */ (baseCrawl), /** @type {import('../types.js').CrawlResult} */ (currentCrawl), { base: base.run_id, current: current.run_id });
            pages = {
              compared: true,
              base_pages: result.base_pages, current_pages: result.current_pages, kept: result.kept,
              redirected_total: result.redirected.length, failing_total: result.failing.length, not_reached_total: result.not_reached.length, added_total: result.added.length,
              redirected: result.redirected.slice(0, limit).map((entry) => ({ path: clip(entry.path, LIMITS.maxStringLength), to: clip(entry.to, LIMITS.maxStringLength) })),
              failing: result.failing.slice(0, limit).map((entry) => ({ path: clip(entry.path, LIMITS.maxStringLength), status: entry.status })),
              not_reached: result.not_reached.slice(0, limit).map((path) => clip(path, LIMITS.maxStringLength)),
              added: result.added.slice(0, limit).map((path) => clip(path, LIMITS.maxStringLength)),
              notes: result.notes,
            };
          }
        }
        return remember({
          base_run_id: comparison.base_run_id,
          run_id: comparison.run_id,
          resolved_total: comparison.resolved.length,
          added_total: comparison.added.length,
          persisting: comparison.persisting,
          scores: comparison.scores,
          notes: comparison.notes,
          resolved: comparison.resolved.slice(0, limit).map(compactFinding),
          added: comparison.added.slice(0, limit).map(compactFinding),
          ...(pages === undefined ? {} : { pages }),
          _note: UNTRUSTED_NOTE,
        }, projectDir, current);
      },
    },
  ];
}
