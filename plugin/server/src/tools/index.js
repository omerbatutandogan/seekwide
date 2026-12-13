// The MCP tools. Every dependency is injected so handlers can be tested
// with fakes; server/src/index.js wires the real modules.

/** @import { AppFiles, CheckDef, CrawlJob, CrawlResult, ImageFileResult, OutboundResult, Profile, Run, RunIndexEntry, Finding, RepoSummary, VitalsData } from '../types.js' */
/** @import { checkImageFiles } from '../net/image-check.js' */
/** @import { fetchAppFiles } from '../net/app-files.js' */
/** @import { fetchLlmsTxt } from '../net/llms-txt.js' */
/** @import { readWordpressVersions } from '../net/wordpress-files.js' */
/** @import { FeedResult } from '../net/wordfence.js' */
/** @import { ToolDef } from '../mcp/stdio.js' */
/** @import { AdMetrics } from '../vitals/crux.js' */
/** @import { ProjectPaths } from '../store/project.js' */
/** @import { ProjectSources } from '../repo/sources.js' */
/** @import { ScoreChange } from '../store/compare.js' */
/** @import { ImportSource, SearchImport } from '../imports/parse.js' */

import { auditTools } from './audit.js';
import { projectTools } from './project.js';
import { crawlTools } from './crawl.js';
import { fixTools } from './fix.js';
import { checkTools } from './checks.js';
import { planTools } from './plan.js';
import { profileTools } from './profile.js';
import { reportTools } from './report.js';
import { runTools } from './runs.js';
import { logTools } from './logs.js';
import { searchDataTools } from './search-data.js';

/**
 * @typedef {Object} Comparison
 * @property {string} base_run_id
 * @property {string} run_id
 * @property {Finding[]} resolved
 * @property {Finding[]} added
 * @property {number} persisting
 * @property {Record<string, ScoreChange>} scores
 * @property {string[]} notes
 */

/**
 * @typedef {Object} ToolDeps
 * @property {{
 *   start(options: {url: string, maxPages?: number, ratePerSec?: number, includeSubdomains?: boolean, allowLoopback?: boolean, deployedUrl?: string}): CrawlJob|Promise<CrawlJob>,
 *   get(id: string): CrawlJob|null,
 *   wait(id: string, timeoutMs: number): Promise<CrawlJob|null>,
 *   result(id: string): Promise<CrawlResult|null>,
 *   storedVitals(id: string, pages: number): Promise<{vitals: VitalsData, measured_at: string}|null>,
 *   storeVitals(id: string, pages: number, vitals: VitalsData, measuredAt: string): Promise<void>,
 *   wasPruned?(id: string): Promise<boolean>,
 * }} crawlManager
 * @property {CheckDef[]} checks
 * @property {(projectDir: string) => ProjectPaths} projectPaths
 * @property {(projectDir: string) => Promise<ProjectPaths>} ensureProject
 * @property {(date: Date, existingIds: string[]) => string} newRunId
 * @property {(projectDir: string, run: Run) => Promise<{runId: string, runDir: string, findingsFile: string, entry: RunIndexEntry}>} saveRun
 * @property {(projectDir: string, ref: string) => Promise<Run>} loadRun
 * @property {(projectDir: string) => Promise<RunIndexEntry[]>} listRuns
 * @property {(projectDir: string) => Promise<Profile|null>} readProfile
 * @property {(projectDir: string, input: unknown, now: Date) => Promise<Profile>} writeProfile
 * @property {(projectDir: string) => Promise<import('../store/plan.js').Plan|null>} readPlan
 * @property {(projectDir: string, items: import('../store/plan.js').PlanItem[], now: Date) => Promise<import('../store/plan.js').Plan>} writePlan
 * @property {(base: Run, current: Run) => Comparison} compareRuns
 * @property {(run: Run, options: object) => string} renderMarkdown
 * @property {(run: Run, options: object) => string} renderHtml
 * @property {(urls: string[], options?: {maxLinks?: number, concurrency?: number, signal?: AbortSignal}) => Promise<Map<string, OutboundResult>>} checkExternalLinks
 * @property {(crawl: CrawlResult, options: {maxPages: number, signal?: AbortSignal, labAudits?: boolean, base?: VitalsData}) => Promise<VitalsData>} measureVitals
 * @property {(crawl: CrawlResult, options: {signal?: AbortSignal}) => Promise<{ads: AdMetrics|null, reason: string|null}>} measureAds
 *   The Chrome UX Report's experimental ad metrics of the crawl's origin (sxo module), with the key bound in like `measureVitals`.
 *   Core Web Vitals of a crawl. The Google API key is bound into this function where the server is
 *   wired, so no tool ever holds it.
 * @property {(urls: string[], options?: Parameters<typeof checkImageFiles>[1]) => Promise<Map<string, ImageFileResult>>} checkImageFiles
 * @property {(siteOrigin: string, options?: Parameters<typeof fetchAppFiles>[1]) => Promise<AppFiles>} fetchAppFiles
 * @property {(siteOrigin: string, options?: Parameters<typeof fetchLlmsTxt>[1]) => Promise<import('../types.js').LlmsTxtResult>} fetchLlmsTxt
 * @property {(options: {signal?: AbortSignal}) => Promise<FeedResult>} loadWordfenceFeed
 *   Wordfence Intelligence's vulnerability feed (security module), with the Wordfence API key and the data folder bound in
 *   where the server is wired, so no tool ever holds the key.
 * @property {(siteOrigin: string, components: {kind: 'plugin'|'theme', slug: string, base?: string}[], options?: Parameters<typeof readWordpressVersions>[2]) => ReturnType<typeof readWordpressVersions>} readWordpressVersions
 * @property {(projectDir: string, sourceDir?: string) => Promise<ProjectSources>} loadProjectSources
 *   Repo mode: what kind of web project a folder holds and which file answers a URL. Reads file names and
 *   package.json as data; throws `RepoError` for a folder that is missing or outside the project.
 * @property {(findings: Finding[], crawl: CrawlResult, sources: ProjectSources) => Promise<{findings: Finding[], summary: RepoSummary, notes: string[]}>} attachSources
 *   Repo mode: add `source` to the findings whose source file can be determined.
 * @property {(projectDir: string, record: SearchImport) => Promise<{file: string, relative: string}>} saveSearchImport
 *   Store an imported export under .seekwide/imports/, replacing the one from the same source.
 * @property {(projectDir: string, source: ImportSource) => Promise<SearchImport|null>} loadSearchImport
 *   The stored import from one source, checked like a run; null when there is none.
 * @property {(projectDir: string, record: import('../imports/parse.js').PageImports) => Promise<{file: string, relative: string}>} savePageImports
 *   Store Search Console's page exports (one entry per page) under .seekwide/imports/, apart from the site-wide import.
 * @property {(projectDir: string) => Promise<import('../imports/parse.js').PageImport[]>} loadPageImports
 *   The stored page exports, checked like a run; empty when there are none.
 * @property {(projectDir: string, record: import('../logs/record.js').LogImport) => Promise<{file: string, relative: string}>} saveLogImport
 *   Store a log import under .seekwide/imports/, replacing the earlier one.
 * @property {(projectDir: string) => Promise<import('../logs/record.js').LogImport|null>} loadLogImport
 *   The stored log import, checked like a run; null when there is none.
 * @property {(projectDir: string, record: import('../imports/ai-record.js').AiImport) => Promise<{file: string, relative: string}>} saveAiImport
 *   Store an AI report import under .seekwide/imports/, replacing the one from the same source.
 * @property {(projectDir: string, source: import('../imports/ai-data.js').AiSource) => Promise<import('../imports/ai-record.js').AiImport|null>} loadAiImport
 * @property {(projectDir: string, record: import('../imports/links-record.js').LinkImport) => Promise<{file: string, relative: string}>} saveLinkImport
 * @property {(projectDir: string, source: import('../imports/links-data.js').LinkSource) => Promise<import('../imports/links-record.js').LinkImport|null>} loadLinkImport
 * @property {(projectDir: string, record: import('../imports/reviews-record.js').ReviewImport) => Promise<{file: string, relative: string}>} saveReviewImport
 * @property {(projectDir: string, source: import('../imports/reviews-data.js').ReviewSource) => Promise<import('../imports/reviews-record.js').ReviewImport|null>} loadReviewImport
 * @property {(projectDir: string, record: import('../imports/youtube-record.js').YoutubeImport) => Promise<{file: string, relative: string}>} saveYoutubeImport
 * @property {(projectDir: string, source: import('../imports/youtube-data.js').YoutubeSource) => Promise<import('../imports/youtube-record.js').YoutubeImport|null>} loadYoutubeImport
 * @property {(projectDir: string, record: import('../imports/social-record.js').SocialImport) => Promise<{file: string, relative: string}>} saveSocialImport
 * @property {(projectDir: string, source: import('../imports/social-data.js').SocialSource) => Promise<import('../imports/social-record.js').SocialImport|null>} loadSocialImport
 * @property {(projectDir: string, record: import('../imports/reach-record.js').ReachImport) => Promise<{file: string, relative: string}>} saveReachImport
 * @property {(projectDir: string, source: import('../imports/reach-data.js').ReachSource) => Promise<import('../imports/reach-record.js').ReachImport|null>} loadReachImport
 * @property {(projectDir: string, record: import('../imports/keywords-record.js').KeywordImport) => Promise<{file: string, relative: string}>} saveKeywordImport
 * @property {(projectDir: string, source: import('../imports/keywords-data.js').KeywordSource) => Promise<import('../imports/keywords-record.js').KeywordImport|null>} loadKeywordImport
 * @property {(projectDir: string, record: import('../imports/trends-record.js').TrendsImport) => Promise<{file: string, relative: string}>} saveTrendsImport
 * @property {(projectDir: string) => Promise<import('../imports/trends-record.js').TrendsImport|null>} loadTrendsImport
 *   The stored AI report import from one source; null when there is none.
 * @property {() => Date} now
 * @property {() => string | null} defaultProjectDir
 *   The project folder when a call names none; null outside Claude Code when the user gave none.
 * @property {{SEEKWIDE_REPORT_BRAND?: string, SEEKWIDE_REPORT_LOGO?: string}} env
 *   The report settings from the environment, and nothing else of it (`toolSettings` in config.js).
 */

/**
 * Build the tool definitions in a fixed order (crawl, project, audit, fix, runs, search data, logs, report, profile, plan, checks).
 * @param {ToolDeps} deps
 * @returns {ToolDef[]}
 */
export function createTools(deps) {
  return [...crawlTools(deps), ...projectTools(deps), ...auditTools(deps), ...fixTools(deps), ...runTools(deps), ...searchDataTools(deps), ...logTools(deps), ...reportTools(deps), ...profileTools(deps), ...planTools(deps), ...checkTools(deps)];
}
