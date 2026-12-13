// The real dependencies of the tools, built from the environment. Kept apart
// from index.js, which starts the server when it is loaded, so that the wiring
// can be tested on its own.

import { allChecks } from './checks/registry.js';
import { dataDir, defaultProjectDir, googleApiKeySetting, toolSettings, wordfenceApiKeySetting } from './config.js';
import { createCrawlManager } from './crawl/manager.js';
import { fetchAppFiles } from './net/app-files.js';
import { fetchLlmsTxt } from './net/llms-txt.js';
import { loadWordfenceFeed } from './net/wordfence.js';
import { readWordpressVersions } from './net/wordpress-files.js';
import { checkImageFiles } from './net/image-check.js';
import { checkExternalLinks } from './net/link-check.js';
import { renderHtml } from './report/html.js';
import { renderMarkdown } from './report/markdown.js';
import { attachSources, loadProjectSources } from './repo/sources.js';
import { compareRuns, ensureProject, listRuns, loadAiImport, loadLinkImport, loadLogImport, loadRun, loadSearchImport, newRunId, projectPaths, readPlan, readProfile, saveAiImport, saveLinkImport, saveLogImport, saveReviewImport, loadReviewImport, saveYoutubeImport, loadYoutubeImport, saveSocialImport, loadSocialImport, saveReachImport, loadReachImport, saveKeywordImport, loadKeywordImport, saveTrendsImport, loadTrendsImport, saveRun, saveSearchImport, savePageImports, loadPageImports, writePlan, writeProfile } from './store/index.js';
import { measureAds } from './vitals/ads.js';
import { measureVitals } from './vitals/measure.js';

/** @import { ToolDeps } from './tools/index.js' */

/**
 * Build the dependencies the tools run with.
 *
 * Guarantees: the Google API key is read from `env` here and nowhere else, and
 * only to be bound into `measureVitals` and `measureAds`; the Wordfence API key
 * likewise, only to be bound into `loadWordfenceFeed`; `env` in the result holds the two
 * report settings and nothing else, so no tool can read a key, or any other
 * variable, from the server's environment. Nothing is read from disk or sent
 * anywhere until a tool is called.
 *
 * @param {NodeJS.ProcessEnv} [env]
 * @param {typeof measureVitals} [measure]  The measurement; tests replace it.
 * @param {typeof loadWordfenceFeed} [loadFeed]  The feed loader; tests replace it.
 * @returns {ToolDeps}
 */
export function createToolDeps(env = process.env, measure = measureVitals, loadFeed = loadWordfenceFeed) {
  return {
    crawlManager: createCrawlManager({ dataDir: dataDir(env) }),
    checks: allChecks(),
    projectPaths,
    ensureProject,
    newRunId,
    saveRun,
    loadRun,
    listRuns,
    readProfile,
    writeProfile,
    readPlan,
    writePlan,
    compareRuns,
    renderMarkdown,
    renderHtml,
    checkExternalLinks,
    checkImageFiles,
    fetchAppFiles,
    fetchLlmsTxt,
    // A key that is set but cannot be used is said to be unusable, never taken for no key.
    measureVitals: (crawl, options) => {
      const { key, unusable } = googleApiKeySetting(env);
      return measure(crawl, { ...options, apiKey: key, ...(unusable ? { apiKeyUnusable: true } : {}) });
    },
    measureAds: (crawl, options) => {
      const { key, unusable } = googleApiKeySetting(env);
      return measureAds(crawl, { ...options, apiKey: key, ...(unusable ? { apiKeyUnusable: true } : {}) });
    },
    // The key is bound in here, like Google's: a tool asks for the feed and never holds the key.
    loadWordfenceFeed: (options) => {
      const { key, unusable } = wordfenceApiKeySetting(env);
      return loadFeed({ ...options, apiKey: key, ...(unusable ? { apiKeyUnusable: true } : {}), dataDir: dataDir(env), now: () => new Date() });
    },
    readWordpressVersions,
    loadProjectSources,
    attachSources,
    saveSearchImport,
    loadSearchImport,
    savePageImports,
    loadPageImports,
    saveLogImport,
    loadLogImport,
    saveAiImport,
    loadAiImport,
    saveLinkImport,
    loadLinkImport,
    saveReviewImport,
    loadReviewImport,
    saveYoutubeImport,
    loadYoutubeImport,
    saveSocialImport,
    loadSocialImport,
    saveReachImport,
    loadReachImport,
    saveKeywordImport,
    loadKeywordImport,
    saveTrendsImport,
    loadTrendsImport,
    now: () => new Date(),
    defaultProjectDir: () => defaultProjectDir(env),
    env: toolSettings(env),
  };
}
