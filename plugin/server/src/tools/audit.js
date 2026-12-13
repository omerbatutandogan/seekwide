// audit_run: run the checks on a finished crawl and save the run.

/** @import { CrawlResult, ModuleScore, OutboundResult, Run, VitalsData } from '../types.js' */
/** @import { ToolDef } from '../mcp/stdio.js' */
/** @import { ToolDeps } from './index.js' */

import { LIMITS, MODULES, RULES_VERSION, SCHEMA_VERSION, SEVERITIES, VERSION } from '../config.js';
import { AUDIT_PANEL_LINK } from '../ui/audit-panel.js';
import { panelResult } from './panel.js';
import { buildContext, runChecks } from '../checks/engine.js';
import { isUnverifiable } from '../checks/page-helpers.js';
import { notRequestedImages } from '../checks/media/select.js';
import { externalLinkUrls, notRequestedLinks } from './audit-links.js';
import { runNotes, skippedChecks, startPage, topGroups } from './audit-summary.js';
import { MEDIA_ARGUMENTS, collectImageFiles, imageFilesNotes } from './audit-media.js';
import { AI_ARGUMENTS, aiNotes, aiSummary, collectAi } from './audit-ai.js';
import { WORDPRESS_ARGUMENTS, collectWordpress, wordpressNotes } from './audit-wordpress.js';
import { collectKeywords } from './audit-keywords.js';
import { aiAccessNotJudged } from '../util/ai-summary.js';
import { SHARING_ARGUMENTS, appFilesNotes, collectAppFiles, collectSocialImages, notRequestedNotes, notRequestedSummary, socialImagesNotes } from './audit-sharing.js';
import { VITALS_ARGUMENTS, collectAds, collectVitals, labAuditsNotes, vitalsOutput } from './audit-vitals.js';
import { JOB_ID_SCHEMA, PROJECT_DIR_SCHEMA, UNTRUSTED_NOTE, countBy, resolveProjectDir, withStoreErrors } from './common.js';
import { finishedCrawl } from './crawl.js';
import { VERIFY_FIXES_SCHEMA, fixBase, fixOutput, fixVerification } from './fix.js';
import { SOURCE_DIR_SCHEMA, auditSources } from './project.js';
import { crawlIdentity } from '../util/site-identity.js';
import { buildObservations, observationNotes } from '../observations/index.js';
import { platformSummary } from '../extract/platform.js';

const TOP_GROUPS = 10;

export { externalLinkUrls };

export const BLOCKED_SCORE_NOTE = 'The crawl was blocked before any page could be read, so there is nothing to score.';

const SAVE_ATTEMPTS = 3;

/**
 * Give the run an id no stored run has and save it. Another audit saving at the
 * same moment can take the id first; the store then refuses with RUN_EXISTS and
 * the next free id is tried.
 * @param {ToolDeps} deps
 * @param {string} projectDir
 * @param {Run} run  Its `run_id` is set here.
 * @param {Date} date
 * @returns {Promise<{runId: string, findingsFile: string}>}
 */
async function saveWithNewId(deps, projectDir, run, date) {
  for (let attempt = 1; ; attempt += 1) {
    const existing = await withStoreErrors(() => deps.listRuns(projectDir));
    run.run_id = deps.newRunId(date, existing.map((entry) => entry.run_id));
    try {
      return await deps.saveRun(projectDir, run);
    } catch (error) {
      const taken = /** @type {{code?: unknown}} */ (error)?.code === 'RUN_EXISTS';
      if (!taken || attempt >= SAVE_ATTEMPTS) {
        return withStoreErrors(() => {
          throw error;
        });
      }
    }
  }
}

/**
 * @param {ToolDeps} deps
 * @returns {ToolDef[]}
 */
export function auditTools(deps) {
  /** Core Web Vitals measurements under way, so that two audits of one crawl ask Google once. */
  const pendingVitals = new Map();
  return [
    {
      name: 'audit_run',
      title: 'Run the audit',
      description:
        'Run the SEO, link, security, media, social sharing (smo), app (aso), AI access and readiness (ai), forms and contact (cro) and search experience (sxo) checks on a finished crawl, save the run under <project>/.seekwide/runs/ and return ' +
        'scores, totals, the top problems and notes on coverage. Accepts crawls that are done or blocked. ' +
        'The security module reads the crawled pages; on a WordPress site with a Wordfence API key set it also downloads Wordfence Intelligence\'s vulnerability feed (at most once a day, ' +
        'naming nothing of the site) and reads the version of up to 30 plugins and themes from their readme.txt and style.css on the site itself, after robots.txt. ' +
        `The media module checks up to ${LIMITS.maxImageChecks} image files the pages show (robots.txt first, then a HEAD request each), which can take a minute. ` +
        `The smo module reads the first ${LIMITS.socialImageReadBytes / 1024} KiB of up to ${LIMITS.maxSocialImageChecks} sharing images (og:image); the aso module reads the site's ` +
        '/.well-known/apple-app-site-association and /.well-known/assetlinks.json, and the apps the site profile declares. ' +
        'The ai module reads what robots.txt tells known AI crawlers (from the crawl; it never pretends to be one), the snippet and Bing directives of the pages, ' +
        'and requests the site\'s /llms.txt once; it is given as a count, never a score, and uses the AI policy the site profile states. ' +
        'The cro module reads the forms of the crawled pages and never submits one or requests its action URL; with it, the PageSpeed Insights lab test also asks for Lighthouse\'s accessibility and best-practices audits. ' +
        'The sxo module reads titles, headings, the viewport and redirects; with a Google API key it asks the Chrome UX Report once for the origin\'s experimental ad metrics. ' +
        'Both add observations: measurements without a threshold that never change a score. ' +
        'No check ever sends a request to Google Play or a social platform. ' +
        'platform_signs counts the pages that carry the marks of WordPress, Shopify, Wix, Squarespace, Webflow or Next.js: a hint to confirm with the user, never stored or scored. ' +
        'External links are checked only when the links module runs. With the seo or cro module, Core Web Vitals are measured ' +
        'for a few pages through Google (PageSpeed Insights and the Chrome UX Report), which can take a minute; ' +
        'when Google refuses or does not answer, those checks are skipped and the audit still completes. ' +
        'With source_dir (repo mode, for a crawl of the project\'s own local server), each finding also names the source file it comes from. ' +
        'With verify_fixes (a re-audit after fixes), the run also says what became of each fixed finding of an earlier run.',
      inputSchema: {
        type: 'object',
        properties: {
          job_id: JOB_ID_SCHEMA,
          modules: {
            type: 'array',
            items: { type: 'string', enum: [...MODULES] },
            maxItems: MODULES.length,
            description: `Modules to run. Defaults to all: ${MODULES.join(', ')}.`,
          },
          check_outbound_links: { type: 'boolean', default: true, description: `With the links module, check up to ${LIMITS.maxOutboundChecks} external links for broken targets.` },
          ...VITALS_ARGUMENTS,
          ...MEDIA_ARGUMENTS,
          ...SHARING_ARGUMENTS,
          ...AI_ARGUMENTS,
          ...WORDPRESS_ARGUMENTS,
          project_dir: PROJECT_DIR_SCHEMA,
          source_dir: {
            ...SOURCE_DIR_SCHEMA,
            description:
              'Repo mode: absolute path of the web project whose local server was crawled, as project_detect returned it. ' +
              'Findings then carry source {file, line, route} where the file can be determined. Accepted only for a crawl of a site on this machine.',
          },
          verify_fixes: VERIFY_FIXES_SCHEMA,
        },
        required: ['job_id'],
        additionalProperties: false,
      },
      ui: AUDIT_PANEL_LINK,
      structured: panelResult(deps, 'audit', async (value) => {
        const projectDir = String(value.project_dir);
        return { projectDir, run: await deps.loadRun(projectDir, String(value.run_id)) };
      }),
      async handler(args, context) {
        // Fires when the client cancels the call: no request starts after that, and nothing is saved.
        const signal = context?.signal;
        const projectDir = resolveProjectDir(args.project_dir, deps.defaultProjectDir);
        // Fail on a bad project folder before spending time on link checks.
        await withStoreErrors(() => deps.ensureProject(projectDir));
        const modules = args.modules && args.modules.length > 0 ? [...new Set(/** @type {string[]} */ (args.modules))] : [...MODULES];
        const crawl = await finishedCrawl(deps.crawlManager, args.job_id);
        // Repo mode. A bad source folder fails here, before any request is sent.
        const sources = await auditSources(deps, projectDir, crawl, args.source_dir);
        // A re-audit after fixes. A base run that cannot be compared fails here too.
        const fixRequest = await fixBase(deps, projectDir, crawl, args.verify_fixes);

        // External links are checked only for the links module (README, "Network and data").
        const linksRequested = modules.includes('links');
        const checkOutbound = linksRequested && (args.check_outbound_links ?? true);
        const external = checkOutbound ? externalLinkUrls(crawl) : [];
        // Core Web Vitals belong to the seo module; the cro module reads Lighthouse's accessibility and best-practices audits
        // from the same lab tests. They are collected while the links are checked.
        const seoRequested = modules.includes('seo');
        const croRequested = modules.includes('cro');
        const askGoogle = args.check_core_web_vitals ?? true;
        const checkVitals = (seoRequested || croRequested) && askGoogle;
        // The sxo module's ad metrics: one Chrome UX Report query of their own, apart from the Core Web Vitals.
        const sxoRequested = modules.includes('sxo');
        // Image files belong to the media module. They are checked after the external links, never at the same time:
        // an image and a link can be on one host, and that host must see one request at a time.
        const mediaRequested = modules.includes('media');
        // Sharing images (smo) and the app association files (aso) come after the image files, one requester after another.
        const smoRequested = modules.includes('smo');
        const asoRequested = modules.includes('aso');
        // The ai module's /llms.txt comes last, after the app association files: one requester after another per host.
        const aiRequested = modules.includes('ai');
        /** @type {Promise<Map<string, OutboundResult>|null>} */
        const links = Promise.resolve(!checkOutbound ? null : external.length === 0
          ? new Map()
          : deps.checkExternalLinks(external, { maxLinks: LIMITS.maxOutboundChecks, concurrency: LIMITS.outboundConcurrency, ...(signal ? { signal } : {}) }));
        const imagesDone = links.catch(() => null).then(() => collectImageFiles(deps, crawl, { requested: mediaRequested, check: args.check_image_files ?? true, signal }));
        const socialDone = imagesDone.catch(() => null).then(() => collectSocialImages(deps, crawl, { requested: smoRequested, check: args.check_social_images ?? true, signal }));
        const appsDone = socialDone.catch(() => null).then(() => collectAppFiles(deps, crawl, projectDir, { requested: asoRequested, check: args.check_app_files ?? true, signal }));
        const aiDone = appsDone.catch(() => null).then(() => collectAi(deps, crawl, projectDir, { requested: aiRequested, check: args.check_llms_txt ?? true, signal }));
        // The WordPress version files (security module) come after /llms.txt, one requester after another per host.
        const wordpressDone = aiDone.catch(() => null).then(() => collectWordpress(deps, crawl, {
          requested: modules.includes('security'), check: args.check_wordpress_versions ?? true, signal,
        }));
        /** @type {[Map<string, OutboundResult>|null, VitalsData|null, Awaited<ReturnType<typeof collectImageFiles>>,
         *   Awaited<ReturnType<typeof collectSocialImages>>, Awaited<ReturnType<typeof collectAppFiles>>, Awaited<ReturnType<typeof collectAi>>,
         *   Awaited<ReturnType<typeof collectAds>>, Awaited<ReturnType<typeof collectWordpress>>]} */
        const [outbound, vitals, images, social, apps, ai, ads, wordpress] = await Promise.all([
          links,
          checkVitals ? collectVitals(deps, crawl, args.core_web_vitals_pages ?? LIMITS.vitalsPagesDefault, pendingVitals, signal, croRequested) : null,
          imagesDone,
          socialDone,
          appsDone,
          aiDone,
          collectAds(deps, crawl, { requested: sxoRequested, check: askGoogle, signal }),
          wordpressDone,
        ]);
        signal?.throwIfAborted();
        // The keyword checks' searches: the profile's, the stored Search Console imports' and Bing's researched keywords. Nothing is requested.
        const keywords = await collectKeywords(deps, crawl, projectDir, { requested: seoRequested });
        const notRequested = notRequestedSummary({
          // Only an external link check that ran leaves links out by rule; without one, no link was checked at all.
          links: checkOutbound ? notRequestedLinks(crawl) : [],
          images: mediaRequested ? notRequestedImages(crawl) : [],
          socialImages: social.notRequested,
        });

        const ctx = buildContext(crawl, {
          outbound, vitals, imageFiles: images.files, imageFilesReason: images.reason,
          socialImages: social.files, socialImagesReason: social.reason, appFiles: apps.files, appFilesReason: apps.reason, apps: apps.apps,
          llmsTxt: ai.llms, llmsTxtReason: ai.reason, aiPolicy: ai.policy, wordpress: wordpress.data, wordpressReason: wordpress.reason,
          pageTargets: keywords.pageTargets, searchQueries: keywords.searchQueries, targetQueries: keywords.targetQueries, brands: keywords.brands,
          pageQueries: keywords.pageQueries, pageTargetsReason: keywords.pageTargetsReason, searchQueriesReason: keywords.searchQueriesReason,
          pageQueriesReason: keywords.pageQueriesReason, keywordResearch: keywords.keywordResearch, keywordResearchReason: keywords.keywordResearchReason,
        });
        const date = deps.now();
        const detectedAt = date.toISOString();
        const result = runChecks(deps.checks, ctx, { modules, detectedAt });
        const mapped = sources === null ? null : await deps.attachSources(result.findings, crawl, sources);
        const findings = mapped === null ? result.findings : mapped.findings;
        const blockedUnread = crawl.blocked !== null && ctx.htmlPages.length === 0;
        /** @type {Record<string, ModuleScore>} */
        const scores = blockedUnread
          ? Object.fromEntries(Object.entries(result.modules).map(([name, score]) => [name, { ...score, score: null, ...('count' in score ? { count: null } : {}), note: BLOCKED_SCORE_NOTE }]))
          : result.modules;

        /** @type {Run} */
        const run = {
          schema_version: SCHEMA_VERSION,
          rules_version: RULES_VERSION,
          plugin_version: VERSION,
          run_id: '',
          created_at: detectedAt,
          start_url: crawl.start_url,
          site_origin: crawl.site_origin,
          crawl: {
            id: crawl.id,
            pages_crawled: crawl.pages.length,
            html_pages: ctx.htmlPages.length,
            indexable_pages: ctx.indexablePages.length,
            unreadable_pages: crawl.pages.filter(isUnverifiable).length,
            truncated: crawl.truncated,
            ...(crawl.time_limit_reached === true ? { time_limit_reached: true } : {}),
            blocked: crawl.blocked,
            robots_status: crawl.robots.status,
            sitemap_urls: crawl.sitemap.urls.length,
            max_pages: crawl.options.max_pages,
            user_agent: crawl.user_agent,
            ...startPage(crawl),
          },
          modules_requested: modules,
          modules: scores,
          checks: result.checks,
          findings,
          core_web_vitals: vitals,
          repo: mapped === null ? null : mapped.summary,
          fixes: null,
          image_files: images.summary,
          social_images: social.summary,
          app_files: apps.summary,
          not_requested: notRequested,
          ai: aiSummary(crawl, ai, aiRequested),
          observations: buildObservations(ctx, modules, { sxo: ads }),
        };
        // A count of what could be judged says what could not: robots.txt refused, failed or not recorded for AI crawlers.
        const notJudged = aiAccessNotJudged(run.ai);
        if (notJudged !== null && run.modules.ai) run.modules.ai = { ...run.modules.ai, note: [run.modules.ai.note, notJudged].filter(Boolean).join(' ') };
        run.fixes = fixVerification(deps, fixRequest, run, crawl);
        signal?.throwIfAborted();
        const saved = await saveWithNewId(deps, projectDir, run, date);

        return {
          run_id: saved.runId,
          project_dir: projectDir,
          files: { findings: saved.findingsFile },
          crawl: run.crawl,
          modules: run.modules,
          totals: {
            findings: result.findings.length,
            by_severity: Object.fromEntries(SEVERITIES.map((severity) => [severity, result.findings.filter((f) => f.severity === severity).length])),
            by_module: countBy(result.findings, (finding) => finding.module),
            checks_run: result.checks.filter((check) => check.status === 'run').length,
            checks_skipped: result.checks.filter((check) => check.status === 'skipped').length,
            checks_failed_to_run: result.checks.filter((check) => check.status === 'error').length,
          },
          top: topGroups(findings, TOP_GROUPS),
          core_web_vitals: vitalsOutput(vitals),
          observations: run.observations ?? null,
          platform_signs: platformSummary(ctx.htmlPages),
          repo: run.repo,
          fix_verification: fixOutput(run.fixes ?? null),
          skipped_checks: skippedChecks(result.checks),
          notes: [
            ...runNotes(
              crawl,
              { requested: linksRequested, checked: checkOutbound, found: external.length },
              { requested: seoRequested || croRequested, checked: checkVitals, vitals },
              mapped === null ? [] : mapped.notes,
            ),
            ...imageFilesNotes(images),
            ...socialImagesNotes(social),
            ...appFilesNotes(apps),
            ...aiNotes(run.ai ?? null, ai),
            ...wordpressNotes(wordpress),
            ...keywords.notes,
            ...observationNotes(ctx, modules),
            ...labAuditsNotes(vitals, croRequested),
            ...notRequestedNotes(notRequested),
          ],
          _note: UNTRUSTED_NOTE,
        };
      },
    },
  ];
}
