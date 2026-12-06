// The real dependencies of the tools, built from the environment. Kept apart
// from index.js, which starts the server when it is loaded, so that the wiring
// can be tested on its own.

import { allChecks } from './checks/registry.js';
import { randomInt } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

import { dataDir, defaultProjectDir, googleApiKeySetting, openAiKeySetting, toolSettings } from './config.js';
import { createCrawlManager } from './crawl/manager.js';
import { fetchAppFiles } from './net/app-files.js';
import { fetchLlmsTxt } from './net/llms-txt.js';
import { checkImageFiles } from './net/image-check.js';
import { checkExternalLinks } from './net/link-check.js';
import { renderHtml } from './report/html.js';
import { renderMarkdown } from './report/markdown.js';
import { attachSources, loadProjectSources } from './repo/sources.js';
import { requestOpenAi } from './visibility/openai.js';
import { latestVisibilityRun, loadPromptSet, newVisibilityRunId, savePromptSet, saveVisibilityRun, compareRuns, ensureProject, listRuns, loadAiImport, loadLinkImport, loadLogImport, loadRun, loadSearchImport, newRunId, projectPaths, readPlan, readProfile, saveAiImport, saveLinkImport, saveLogImport, saveReviewImport, loadReviewImport, saveYoutubeImport, loadYoutubeImport, saveSocialImport, loadSocialImport, saveReachImport, loadReachImport, saveRun, saveSearchImport, writePlan, writeProfile } from './store/index.js';
import { measureAds } from './vitals/ads.js';
import { measureVitals } from './vitals/measure.js';

/** @import { ToolDeps } from './tools/index.js' */

/**
 * Build the dependencies the tools run with.
 *
 * Guarantees: the Google API key is read from `env` here and nowhere else, and
 * only to be bound into `measureVitals` and `measureAds`; the OpenAI API key
 * likewise, only to be bound into `askOpenAi`, and the tools learn of it only
 * whether it is set (`openAiKey`); `env` in the result holds the report and
 * answer-keeping settings and nothing else, so no tool can read a key, or any
 * other variable, from the server's environment. Nothing is read from disk or
 * sent anywhere until a tool is called.
 *
 * @param {NodeJS.ProcessEnv} [env]
 * @param {typeof measureVitals} [measure]  The measurement; tests replace it.
 * @param {typeof requestOpenAi} [askOpenAiWith]  The OpenAI request; tests replace it.
 * @returns {ToolDeps}
 */
export function createToolDeps(env = process.env, measure = measureVitals, askOpenAiWith = requestOpenAi) {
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
    openAiKey: () => {
      const { key, unusable } = openAiKeySetting(env);
      return key !== null ? 'set' : unusable ? 'unusable' : 'missing';
    },
    // The key is read again for each request, so it never sits in the tools' dependencies.
    askOpenAi: (body, options = {}) => {
      const { key } = openAiKeySetting(env);
      if (key === null) return Promise.resolve({ ok: false, failure: { kind: 'key_invalid', status: 0, code: null, retry_after: null } });
      return askOpenAiWith(body, { ...options, apiKey: key });
    },
    savePromptSet,
    loadPromptSet,
    newVisibilityRunId,
    saveVisibilityRun,
    latestVisibilityRun,
    randomSeed: () => randomInt(0, 2 ** 32),
    sleep: (ms, signal) => delay(ms, undefined, { signal }).catch(() => undefined),
    loadProjectSources,
    attachSources,
    saveSearchImport,
    loadSearchImport,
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
    now: () => new Date(),
    defaultProjectDir: () => defaultProjectDir(env),
    env: toolSettings(env),
  };
}
