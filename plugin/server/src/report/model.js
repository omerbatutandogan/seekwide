/** @import { Run } from '../types.js' */
/** @import { RunComparison } from '../store/compare.js' */

import { countText } from '../checks/scoring.js';
import { SEVERITIES } from '../config.js';
import { clip, collapseWhitespace } from '../util/strings.js';
import { aiLayer, viewAi } from './ai.js';
import { viewLogs } from './logs.js';
import { aiVisibilityLayer, viewAiVisibility } from './ai-visibility.js';
import { viewLinks } from './links.js';
import { viewReviews } from './reviews.js';
import { viewYoutube } from './youtube.js';
import { viewSocial } from './social.js';
import { viewReach } from './reach.js';
import { viewKeywords } from './keywords.js';
import { viewTrends } from './trends.js';
import { viewInternalLinks } from './internal-links.js';
import { viewProgress } from './progress.js';
import { viewObservations } from './observations.js';
import { readOptions } from './options.js';
import { aiAccessNotJudged } from '../util/ai-summary.js';
import { methodSections, reportTitle } from './copy.js';
import { WORDFENCE_CHECKS, wordfenceCopyrights } from './wordfence.js';
import { changeList, groupByCheck, viewFinding, withLimits } from './findings.js';
import { viewFixes } from './fixes.js';
import { factualSummary, moduleLabel } from './facts.js';
import { REPO_FRAMEWORKS, orderModules, startFacts, unreadablePages, viewBlock, viewScope } from './scope.js';
import { compareText, num, obj, str, text } from './values.js';
import { prioritize, searchLayer, viewSearch } from './search.js';
import { describeVitals, viewLayers, viewVitals } from './vitals.js';

const TOP_FIX_GROUPS = 10;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * The distinct copyrights of the Wordfence records a run's findings show, whole, or null when no finding shows a record.
 * @param {Run} run
 * @returns {import('./wordfence.js').WordfenceCopyrightView[]|null}
 */
export function wordfenceNotices(run) {
  const findings = Array.isArray(run.findings) ? run.findings : [];
  if (!findings.some((finding) => WORDFENCE_CHECKS.has(str(obj(finding).check_id)))) return null;
  return wordfenceCopyrights(findings);
}

/**
 * @param {string} iso
 * @returns {{long: string, iso: string}}
 */
function formatDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return { long: clip(iso, 40), iso: clip(iso, 40) };
  return { long: `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`, iso: date.toISOString().slice(0, 10) };
}

/**
 * @param {unknown} value
 * @returns {number|null}
 */
const roundedOrNull = (value) => (typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : null);

/**
 * A stored count of a score given as one, checked again: whole numbers, `passed` at most `of`. Null otherwise.
 * @param {unknown} value
 * @returns {{passed: number, of: number}|null}
 */
function viewCount(value) {
  const { passed, of } = obj(value);
  return Number.isSafeInteger(passed) && Number.isSafeInteger(of) && 0 <= /** @type {number} */ (passed) && /** @type {number} */ (passed) <= /** @type {number} */ (of)
    ? { passed: /** @type {number} */ (passed), of: /** @type {number} */ (of) }
    : null;
}

/**
 * The text of a score that is given as a count, or null for a score of 0 to 100.
 * @param {string} name
 * @param {unknown} value
 * @returns {string|null}
 */
function countView(name, value) {
  const count = viewCount(value);
  return count === null ? null : countText(name, count);
}

/**
 * @param {RunComparison} comparison
 */
function viewComparison(comparison) {
  const scores = obj(comparison.scores);
  const list = (/** @type {unknown} */ value) => (Array.isArray(value) ? value : []);
  return {
    baseRunId: str(comparison.base_run_id),
    runId: str(comparison.run_id),
    persisting: num(comparison.persisting),
    resolved: changeList(list(comparison.resolved).map(viewFinding)),
    added: changeList(list(comparison.added).map(viewFinding)),
    scores: orderModules(Object.keys(scores)).map((name) => {
      const entry = obj(scores[name]);
      return {
        label: moduleLabel(name), from: roundedOrNull(entry.from), to: roundedOrNull(entry.to), delta: roundedOrNull(entry.delta),
        // A score given as a count is shown as the count ("2 of 3 recommended headers set").
        fromText: countView(name, entry.from_count), toText: countView(name, entry.to_count),
      };
    }),
    notes: list(comparison.notes).filter((note) => typeof note === 'string').map((note) => clip(note, 600)),
  };
}

/**
 * @param {Run} run
 */
function viewScores(run) {
  const modules = obj(run.modules);
  return orderModules(Object.keys(modules)).map((name) => {
    const m = obj(modules[name]);
    const notJudged = name === 'ai' ? aiAccessNotJudged(run.ai) : null;
    const plain = countView(name, m.count);
    // The ai count says what it could not judge, as the run's own note does.
    const counted = plain !== null && notJudged !== null ? `${plain}. ${notJudged}` : plain;
    const score = counted === null && typeof m.score === 'number' && Number.isFinite(m.score) ? Math.min(100, Math.max(0, Math.round(m.score))) : null;
    return {
      module: name,
      label: moduleLabel(name),
      score,
      // A score given as a count ("0 of 3 recommended headers set"), shown instead of a number out of 100.
      counted,
      // The same count as numbers, for the HTML report's picture of it; null for a score of 0 to 100.
      count: counted === null ? null : viewCount(m.count),
      coverage: Math.min(1, Math.max(0, num(m.coverage))),
      checksRun: num(m.checks_run),
      checksTotal: num(m.checks_total),
      checksSkipped: num(m.checks_skipped),
      // Why there is no score. Runs stored before the note existed have none.
      note: score === null && counted === null ? text(m.note) || null : null,
    };
  });
}

/**
 * The layers with the AI search readiness layer after technical eligibility, for a run of the ai module.
 * @param {ReturnType<typeof viewLayers>} layers
 * @param {ReturnType<typeof viewAi>} ai
 * @returns {ReturnType<typeof viewLayers>}
 */
function withAiLayer(layers, ai) {
  return ai === null ? layers : [layers[0], aiLayer(ai), ...layers.slice(1)];
}

/**
 * Build the format-neutral content of the report. Both renderers display this
 * same structure, so Markdown and HTML always agree. Pure: depends only on its
 * arguments, and dates come from `run.created_at`.
 * @param {Run} run
 * @param {object} [options] Same options as `renderMarkdown`.
 */
export function buildReport(run, options = {}) {
  if (run === null || typeof run !== 'object' || !Array.isArray(run.findings) || !Array.isArray(run.checks)) {
    throw new TypeError('A report needs a Run with `findings` and `checks` arrays.');
  }
  const opts = readOptions(run, options);
  const crawl = obj(run.crawl);
  const findings = run.findings.map(viewFinding);
  // With imported search data, groups of one severity are ordered by the impressions of their pages (report/search.js).
  const groups = withLimits(prioritize(groupByCheck(findings), opts.search), opts.maxUrls);
  const severityCounts = Object.fromEntries(SEVERITIES.map((s) => [s, findings.filter((f) => f.severity === s).length]));
  const checksRun = run.checks.filter((check) => check.status === 'run').length;
  // A crawl blocked before any page was read: count the checks that had anything to look at, not those that ran on nothing.
  const blockedUnread = obj(crawl.blocked).reason !== undefined && crawl.html_pages === 0;
  const checksWithUnits = run.checks.filter((check) => check.status === 'run' && num(obj(check).applicable) > 0).length;
  const scores = viewScores(run);
  const blocked = viewBlock(crawl.blocked);
  const vitals = viewVitals(run);
  let host = text(run.site_origin);
  try {
    host = new URL(str(run.start_url)).host || host;
  } catch {
    // An unparsable start URL is shown as stored.
  }

  const factual = () =>
    factualSummary({
      host,
      pages: num(crawl.pages_crawled),
      htmlPages: num(crawl.html_pages),
      indexablePages: num(crawl.indexable_pages),
      maxPages: num(crawl.max_pages),
      checksRun,
      checksTotal: run.checks.length,
      findings: findings.length,
      checksWithFindings: groups.length,
      severityCounts,
      scores: scores.map(({ label, score, counted }) => ({ label, score, counted })),
      truncated: crawl.truncated === true,
      timeLimited: crawl.time_limit_reached === true,
      blocked,
      unreadablePages: unreadablePages(run),
      vitals: describeVitals(vitals),
      nothingRead: blockedUnread,
      ...startFacts(crawl),
    });

  const aiView = viewAi(run);
  const aiVisibility = viewAiVisibility(opts.aiSearch);
  return {
    title: reportTitle(run.modules_requested),
    host,
    startUrl: str(run.start_url),
    runId: str(run.run_id),
    date: formatDate(str(run.created_at)),
    brand: opts.brand,
    logo: opts.logo,
    summary: opts.summary
      ? { written: true, paragraphs: opts.summary.split(/\n\s*\n/).map((p) => collapseWhitespace(p)).filter(Boolean) }
      : { written: false, paragraphs: factual() },
    pagesCrawled: num(crawl.pages_crawled),
    figures: [
      { label: 'Pages crawled', value: String(num(crawl.pages_crawled)) },
      { label: 'Findings', value: String(findings.length) },
      { label: 'Critical or high', value: String(severityCounts.critical + severityCounts.high) },
      blockedUnread
        ? { label: 'Checks with anything to check', value: `${checksWithUnits} of ${run.checks.length}` }
        : { label: 'Checks run', value: `${checksRun} of ${run.checks.length}` },
    ],
    scope: viewScope(run, { host, blocked }),
    fixes: viewFixes(run),
    layers: withAiLayer(viewLayers(vitals, opts.search.length > 0 ? searchLayer(opts.search) : null, aiVisibility === null ? null : aiVisibilityLayer(aiVisibility)), aiView),
    aiVisibility,
    ai: aiView,
    observations: viewObservations(run),
    search: viewSearch(opts.search, findings),
    keywords: viewKeywords(opts.keywords),
    trends: viewTrends(opts.trends),
    internalLinks: viewInternalLinks(run),
    links: viewLinks(opts.links),
    reviews: opts.reviews === null ? null : viewReviews(opts.reviews.data, opts.reviews.declared),
    youtube: viewYoutube(opts.youtube),
    social: viewSocial(opts.social),
    reach: viewReach(opts.reach),
    logs: viewLogs(opts.logs, run),
    scores,
    vitals,
    groups,
    topFixes: groups.slice(0, TOP_FIX_GROUPS),
    recommendations: opts.recommendations,
    notRun: run.checks
      .filter((check) => check.status !== 'run')
      .map((check) => ({ id: str(check.id), status: check.status === 'error' ? 'error' : 'skipped', reason: text(check.skip_reason, 'No reason recorded.') }))
      .sort((a, b) => compareText(a.id, b.id)),
    comparison: opts.comparison ? viewComparison(opts.comparison) : null,
    progress: opts.progress === null ? null : viewProgress(opts.progress.runs, opts.progress),
    method: methodSections({
      pluginVersion: text(run.plugin_version, 'unknown'), rulesVersion: text(run.rules_version, 'unknown'), vitals: vitals !== null,
      repo: REPO_FRAMEWORKS.includes(str(obj(run.repo).framework)), security: Array.isArray(run.modules_requested) && run.modules_requested.includes('security'),
      media: Array.isArray(run.modules_requested) && run.modules_requested.includes('media'), search: opts.search.length > 0,
      smo: Array.isArray(run.modules_requested) && run.modules_requested.includes('smo'),
      aso: Array.isArray(run.modules_requested) && run.modules_requested.includes('aso'),
      ai: aiView !== null,
      wordfence: wordfenceNotices(run),
    }),
    pluginVersion: text(run.plugin_version, 'unknown'),
    rulesVersion: text(run.rules_version, 'unknown'),
  };
}
