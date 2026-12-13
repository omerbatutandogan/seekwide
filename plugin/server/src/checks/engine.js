/** @import { KeywordRow, PageQueries, PageTarget, SearchQueryRow, WordPressData, AiPolicy, AppFiles, AppsProfile, CheckContext, LlmsTxtResult, CheckDef, CheckResult, CheckStat, CrawlResult, Finding, AuditResult, ImageFileResult, InlinkRef, OutboundResult, PageRecord, VitalsData } from '../types.js' */

import { LIMITS, SEVERITIES } from '../config.js';
import { shortId } from '../util/hash.js';
import { crawlIdentity } from '../util/site-identity.js';
import { aiRobotsReason, groupsRecorded } from '../crawl/ai-robots.js';
import { isRefusedSitemap } from './page-helpers.js';
import { scoreModules } from './scoring.js';

/** Why a measurement that has lab data has no lab audits. */
export const LAB_AUDITS_NOT_ASKED = 'Needs Lighthouse\'s accessibility and best-practices audits, which the lab tests of this measurement did not ask for. Audit with the cro module to have them asked for.';

/**
 * Whether the records name the JSON-LD entities' `@id`, `name`, `url` and
 * `logo`: false when a record made before rule set 0.2.2 (or before 0.1.9,
 * without `profiles`) has a valid JSON-LD block.
 * @param {PageRecord[]} pages
 */
function entitiesRecorded(pages) {
  return pages.every((page) => page.jsonld.every((block) => !block.valid
    || (Array.isArray(block.profiles) && block.profiles.every((entity) => entity.name !== undefined))));
}

const SKIP_REASONS = {
  full_crawl: 'Needs a complete crawl. This crawl stopped at a limit (of pages, of size or of time) or was blocked.',
  sitemap: 'Needs an XML sitemap. None was found.',
  robots: 'Needs a readable robots.txt.',
  outbound: 'Needs external link checks. They were not run.',
  lab_data: 'Needs lab data from PageSpeed Insights. It was not collected.',
  field_data: 'Needs field data from the Chrome UX Report. It was not collected.',
  live_site: 'Needs the deployed site: this crawl was of a server on this machine, whose responses say nothing about the live site.',
  image_files: 'Needs the image files to be checked. They were not.',
  social_images: 'Needs the sharing images to be checked. They were not.',
  app_files: 'Needs the app association files of the site to be read. They were not.',
  llms_txt: 'Needs the site\'s /llms.txt to be requested. It was not.',
  ai_robots: 'Needs what robots.txt tells AI crawlers. This crawl did not record it.',
  ai_groups: 'Needs how the AI crawlers\' own robots.txt groups compare with the general group. This crawl was made before rule set 0.2.5 and did not record it. Crawl the site again.',
  lab_audits: 'Needs Lighthouse\'s accessibility and best-practices audits from PageSpeed Insights. They were not collected.',
  form_pages: 'Needs the reading of forms the cro checks use. This crawl was made before rule set 0.2.1 and did not record it. Crawl the site again.',
  local_pages: 'Needs what the pages\' LocalBusiness markup gives (address, telephone, coordinates, opening hours). This crawl was made before rule set 0.2.3 and did not record it. Crawl the site again.',
  article_pages: 'Needs the authors and dates of the pages\' Article markup. This crawl was made before rule set 0.2.4 and did not record them. Crawl the site again.',
  product_pages: 'Needs what the pages\' Product markup says of names, offers and ratings. This crawl was made before rule set 0.2.8 and did not record it. Crawl the site again.',
  agent_pages: 'Needs the buttons and the WebMCP attributes of the pages\' forms. This crawl was made before rule set 0.2.2 and did not record them. Crawl the site again.',
  entity_pages: 'Needs the name, address and logo of the organisations in the pages\' JSON-LD. This crawl was made before rule set 0.2.2 and did not record them. Crawl the site again.',
  wordpress_feed: 'Needs Wordfence Intelligence\'s vulnerability feed. It was not loaded.',
  page_targets: 'Needs the search a page is meant for: set page_targets in the profile with /seekwide:setup, or import a Search Console export filtered to the page with search_data_import.',
  page_queries: 'Needs the searches of two or more pages of this site: import a Search Console export filtered to each page with search_data_import.',
  search_queries: 'Needs the searches people made: import a Search Console export with search_data_import, or set target_queries in the profile.',
  keyword_research: 'Needs a keyword research export: import the Keyword Research export of Bing Webmaster Tools with search_data_import.',
  ai_pages: 'Needs the page signals the AI checks read (Bing\'s directives, data-nosnippet, scripts). This crawl was made before rule set 0.2.0 and did not record them. Crawl the site again.',
};

/**
 * Why there are no sitemap URLs when sitemap files were found, or null when
 * none was found (the plain reason applies) or URLs were read.
 * @param {CrawlResult} crawl
 * @returns {string|null}
 */
function unreadSitemapReason(crawl) {
  const { files, urls } = crawl.sitemap;
  if (urls.length > 0 || files.length === 0) return null;
  const refused = files.find(isRefusedSitemap);
  if (refused) return `Needs the URLs of an XML sitemap. The site refused the crawler's request for its sitemap (HTTP ${refused.status}), so none were read.`;
  return 'Needs the URLs of an XML sitemap. The sitemap files that were found gave none that could be read.';
}

/**
 * Build the read-only view that checks run against.
 * @param {CrawlResult} crawl
 * @param {{outbound?: Map<string, OutboundResult>|null, vitals?: VitalsData|null, imageFiles?: Map<string, ImageFileResult>|null,
 *          imageFilesReason?: string, socialImages?: Map<string, ImageFileResult>|null, socialImagesReason?: string,
 *          appFiles?: AppFiles|null, appFilesReason?: string, apps?: AppsProfile|null,
 *          llmsTxt?: LlmsTxtResult|null, llmsTxtReason?: string, aiPolicy?: AiPolicy|null,
 *          wordpress?: WordPressData|null, wordpressReason?: string,
 *          pageTargets?: PageTarget[], searchQueries?: SearchQueryRow[], targetQueries?: string[], brands?: string[],
 *          pageQueries?: PageQueries[], pageTargetsReason?: string, searchQueriesReason?: string, pageQueriesReason?: string,
 *          keywordResearch?: KeywordRow[], keywordResearchReason?: string}} [extras]
 *   What was collected besides the crawl: external link results, Core Web Vitals, image files, sharing images and the app
 *   association files; a `…Reason` says why one was not collected, when the collector knows. `apps` is what the site
 *   profile declares about the site's apps, `aiPolicy` the AI policy it states, `llmsTxt` what the site answered at /llms.txt,
 *   `wordpress` the WordPress versions and the vulnerability feed (security module). `pageTargets`, `targetQueries` and
 *   `brands` come from the site profile and `searchQueries` from the stored Search Console import (seo.keywords.*);
 *   `pageQueries` from its page exports, which add page targets too; `pageTargetsReason`, `searchQueriesReason` and
 *   `pageQueriesReason` say why they are missing, when the collector knows. `keywordResearch` holds the keywords of the
 *   stored Bing Keyword Research import, `keywordResearchReason` why there are none, when it was damaged.
 * @returns {CheckContext}
 */
export function buildContext(crawl, extras = {}) {
  const pages = crawl.pages;
  /** @type {Map<string, PageRecord>} */
  const pageByUrl = new Map();
  for (const page of pages) {
    if (!pageByUrl.has(page.url)) pageByUrl.set(page.url, page);
  }

  const htmlPages = pages.filter((page) => page.status === 200 && page.is_html);
  const indexablePages = pages.filter((page) => page.indexability.indexable);

  /** @type {Map<string, InlinkRef[]>} */
  const inlinks = new Map();
  for (const page of htmlPages) {
    for (const link of page.links) {
      if (!link.internal || link.url === null) continue;
      const list = inlinks.get(link.url);
      if (list) list.push({ from: page.url, link });
      else inlinks.set(link.url, [{ from: page.url, link }]);
    }
  }

  const outbound = extras.outbound ?? null;
  const capabilities = new Set();
  if (!crawl.truncated && crawl.blocked === null) capabilities.add('full_crawl');
  if (crawl.sitemap.urls.length > 0) capabilities.add('sitemap');
  if (crawl.robots.status === 'ok') capabilities.add('robots');
  if (outbound !== null) capabilities.add('outbound');
  if (crawl.options.local !== true) capabilities.add('live_site');
  const imageFiles = extras.imageFiles ?? null;
  if (imageFiles !== null) capabilities.add('image_files');

  // Core Web Vitals come from outside services that can refuse or have nothing
  // to say; the collector's own reason is what a skipped check reports.
  const vitals = extras.vitals ?? null;
  /** @type {Record<string, string>} */
  const skipReasons = {};
  const sitemapReason = unreadSitemapReason(crawl);
  if (sitemapReason !== null) skipReasons.sitemap = sitemapReason;
  if (imageFiles === null && extras.imageFilesReason) skipReasons.image_files = extras.imageFilesReason;
  const socialImages = extras.socialImages ?? null;
  if (socialImages !== null) capabilities.add('social_images');
  else if (extras.socialImagesReason) skipReasons.social_images = extras.socialImagesReason;
  const appFiles = extras.appFiles ?? null;
  if (appFiles !== null) capabilities.add('app_files');
  else if (extras.appFilesReason) skipReasons.app_files = extras.appFilesReason;
  // The ai module's crawl data: what robots.txt tells AI crawlers, and the page signals of records made since rule set 0.2.0.
  const aiReason = aiRobotsReason(crawl);
  if (aiReason === null) capabilities.add('ai_robots');
  else skipReasons.ai_robots = aiReason;
  // Without ai_robots, its own reason says why the checks that need both are skipped.
  if (!crawl.ai_robots || groupsRecorded(crawl.ai_robots)) capabilities.add('ai_groups');
  if (pages.length === 0 || pages.some((page) => page.ai !== undefined)) capabilities.add('ai_pages');
  if (pages.length === 0 || pages.some((page) => page.forms !== undefined)) capabilities.add('form_pages');
  if (entitiesRecorded(htmlPages)) capabilities.add('entity_pages');
  if (htmlPages.every((page) => page.jsonld.every((block) => !block.valid || (block.profiles ?? []).every((entity) => entity.local !== undefined)))) capabilities.add('local_pages');
  if (htmlPages.every((page) => page.jsonld.every((block) => !block.valid || block.articles !== undefined))) capabilities.add('article_pages');
  if (htmlPages.every((page) => page.jsonld.every((block) => !block.valid || block.products !== undefined))) capabilities.add('product_pages');
  if (pages.length === 0 || pages.some((page) => page.forms?.buttons !== undefined)) capabilities.add('agent_pages');
  const llmsTxt = extras.llmsTxt ?? null;
  if (llmsTxt !== null) capabilities.add('llms_txt');
  else if (extras.llmsTxtReason) skipReasons.llms_txt = extras.llmsTxtReason;
  const wordpress = extras.wordpress ?? null;
  if (wordpress !== null) capabilities.add('wordpress_feed');
  else if (extras.wordpressReason) skipReasons.wordpress_feed = extras.wordpressReason;
  // The seo.keywords checks: the searches the profile names and the searches of the imported export.
  const pageTargets = extras.pageTargets ?? [];
  const searchQueries = extras.searchQueries ?? [];
  const targetQueries = extras.targetQueries ?? [];
  if (pageTargets.length > 0) capabilities.add('page_targets');
  else if (extras.pageTargetsReason) skipReasons.page_targets = extras.pageTargetsReason;
  if (searchQueries.length > 0 || targetQueries.length > 0) capabilities.add('search_queries');
  else if (extras.searchQueriesReason) skipReasons.search_queries = extras.searchQueriesReason;
  const pageQueries = extras.pageQueries ?? [];
  if (pageQueries.length >= 2) capabilities.add('page_queries');
  else if (extras.pageQueriesReason) skipReasons.page_queries = extras.pageQueriesReason;
  const keywordResearch = extras.keywordResearch ?? [];
  if (keywordResearch.length > 0) capabilities.add('keyword_research');
  else if (extras.keywordResearchReason) skipReasons.keyword_research = extras.keywordResearchReason;
  if (vitals !== null) {
    if (vitals.lab.available) capabilities.add('lab_data');
    else if (vitals.lab.reason) skipReasons.lab_data = vitals.lab.reason;
    if (vitals.field.available) capabilities.add('field_data');
    else if (vitals.field.reason) skipReasons.field_data = vitals.field.reason;
    // The cro module's lab audits come with the lab test when it asked for them.
    if (vitals.pages.some((page) => page.lab?.audits !== undefined)) capabilities.add('lab_audits');
    else if (!vitals.lab.available && vitals.lab.reason) skipReasons.lab_audits = vitals.lab.reason;
    else if (vitals.lab.audits_requested !== true) skipReasons.lab_audits = LAB_AUDITS_NOT_ASKED;
    else if (vitals.lab.audits_reason) skipReasons.lab_audits = vitals.lab.audits_reason;
  }

  /** @param {string} url */
  const resolve = (url) => {
    let record = pageByUrl.get(url);
    // A redirect record already points at the end of its chain, so one hop is
    // normally enough; the loop guards against a chain that was cut short.
    for (let hop = 0; hop < LIMITS.maxRedirects + 1; hop += 1) {
      if (!record || record.final_url === record.url) break;
      const next = pageByUrl.get(record.final_url);
      if (!next) return undefined;
      record = next;
    }
    return record;
  };

  return {
    crawl,
    pages,
    htmlPages,
    indexablePages,
    pageByUrl,
    inlinks,
    sitemapUrls: new Set(crawl.sitemap.urls),
    site: {
      origin: crawl.site_origin,
      host: crawl.site_host,
      https: crawl.site_origin.startsWith('https://'),
      start_url: crawl.start_url,
    },
    identity: crawlIdentity(crawl),
    capabilities,
    skipReasons,
    outbound,
    vitals,
    imageFiles,
    socialImages,
    appFiles,
    apps: extras.apps ?? {},
    aiPolicy: extras.aiPolicy ?? null,
    llmsTxt,
    wordpress,
    pageTargets,
    pageQueries,
    searchQueries,
    targetQueries,
    brands: extras.brands ?? [],
    keywordResearch,
    resolve,
  };
}

/**
 * @param {unknown} result
 * @param {CheckDef} check
 * @returns {asserts result is CheckResult}
 */
function assertResult(result, check) {
  const r = /** @type {Partial<CheckResult>|null} */ (result);
  if (r === null || typeof r !== 'object') {
    throw new TypeError(`${check.id} returned a non-object result`);
  }
  if (r.status !== 'pass' && r.status !== 'fail') {
    throw new TypeError(`${check.id} returned a result with status ${JSON.stringify(r.status)}`);
  }
  if (r.url !== null && typeof r.url !== 'string') {
    throw new TypeError(`${check.id} returned a result without a url (use null for site-level results)`);
  }
}

/**
 * @param {string|null|undefined} a
 * @param {string|null|undefined} b
 */
function compareStrings(a, b) {
  const left = a ?? '';
  const right = b ?? '';
  if (left < right) return -1;
  return left > right ? 1 : 0;
}

/**
 * The lower of a result's severity and its check's; the check's when the result gives none, an unknown one or
 * `info`, which only a check of weight 0 has.
 * @param {string|undefined} result
 * @param {CheckDef['severity']} check
 * @returns {CheckDef['severity']}
 */
function lowerSeverity(result, check) {
  const at = result === undefined || result === 'info' ? -1 : SEVERITIES.indexOf(result);
  return at > SEVERITIES.indexOf(check) ? /** @type {CheckDef['severity']} */ (SEVERITIES[at]) : check;
}

/**
 * Run checks against a crawl and turn failures into findings.
 *
 * The output depends only on the inputs: checks run in id order, findings are
 * sorted, and the timestamp comes from the caller.
 *
 * @param {CheckDef[]} checks
 * @param {CheckContext} ctx
 * @param {{modules?: string[], detectedAt: string}} options
 * @returns {AuditResult}
 */
export function runChecks(checks, ctx, options) {
  const selected = checks
    .filter((check) => !options.modules || options.modules.includes(check.module))
    .sort((a, b) => compareStrings(a.id, b.id));

  /** @type {CheckStat[]} */
  const stats = [];
  /** @type {Finding[]} */
  const findings = [];

  for (const check of selected) {
    const missing = check.requires.filter((capability) => !ctx.capabilities.has(capability));
    if (missing.length > 0) {
      const reason = missing
        .map((capability) => ctx.skipReasons[capability] ?? SKIP_REASONS[/** @type {keyof typeof SKIP_REASONS} */ (capability)] ?? `Needs ${capability}.`)
        .join(' ');
      stats.push({ id: check.id, module: check.module, status: 'skipped', skip_reason: reason, applicable: 0, passed: 0, failed: 0 });
      continue;
    }

    /** @type {CheckResult[]} */
    let results;
    try {
      results = check.run(ctx);
      if (!Array.isArray(results)) throw new TypeError(`${check.id} did not return an array`);
      for (const result of results) assertResult(result, check);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      stats.push({ id: check.id, module: check.module, status: 'error', skip_reason: `Check failed to run: ${message}`, applicable: 0, passed: 0, failed: 0 });
      continue;
    }

    const failures = results
      .filter((result) => result.status === 'fail')
      .sort((a, b) => compareStrings(a.url, b.url) || compareStrings(a.selector, b.selector));

    stats.push({
      id: check.id,
      module: check.module,
      status: 'run',
      skip_reason: null,
      applicable: results.length,
      passed: results.length - failures.length,
      failed: failures.length,
    });

    /** @type {Map<string, number>} */
    const seen = new Map();
    for (const failure of failures) {
      const baseId = shortId(check.id, failure.url ?? '', failure.selector ?? '');
      const repeat = seen.get(baseId) ?? 0;
      seen.set(baseId, repeat + 1);
      findings.push({
        // Two failures with the same URL and selector get distinct, still stable ids.
        id: repeat === 0 ? baseId : shortId(check.id, failure.url ?? '', failure.selector ?? '', String(repeat)),
        check_id: check.id,
        module: check.module,
        engine: 'code',
        title: check.title,
        // A result can lower its finding's severity (a WordPress vulnerability's CVSS rating), never raise it.
        severity: lowerSeverity(failure.severity, check.severity),
        weight: check.weight,
        impact: check.impact,
        effort: check.effort,
        // A result can lower its finding's confidence to likely (a temporary redirect), never raise it.
        confidence: failure.confidence === 'likely' ? 'likely' : check.confidence,
        status: 'fail',
        url: failure.url,
        selector: failure.selector ?? null,
        line: failure.line ?? null,
        evidence: failure.evidence ?? {},
        related_urls: (failure.related_urls ?? []).slice(0, LIMITS.maxRelatedUrls),
        recommendation: check.recommendation,
        fix: failure.fix ?? null,
        doc_ref: check.doc_ref,
        detected_at: options.detectedAt,
      });
    }
  }

  findings.sort(
    (a, b) =>
      SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) ||
      compareStrings(a.check_id, b.check_id) ||
      compareStrings(a.url, b.url) ||
      compareStrings(a.selector, b.selector) ||
      compareStrings(a.id, b.id),
  );

  return { findings, checks: stats, modules: scoreModules(stats, selected) };
}
