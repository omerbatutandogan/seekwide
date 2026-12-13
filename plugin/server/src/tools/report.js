// report_render: write the Markdown and HTML reports of a saved run.

/** @import { ToolDef } from '../mcp/stdio.js' */
/** @import { ToolDeps } from './index.js' */

import { ToolError } from '../mcp/stdio.js';
import { InputError } from '../util/errors.js';
import { writeFileAtomic } from '../store/fs-util.js';
import { ensureRunDir } from '../store/project.js';
import { PROJECT_DIR_SCHEMA, loadBaseRun, resolveProjectDir, runRefSchema, settingValue, withStoreErrors } from './common.js';
import { IMPORT_SOURCES } from '../imports/parse.js';
import { AI_SOURCES } from '../imports/ai-data.js';
import { LINK_SOURCES } from '../imports/links-data.js';
import { linkStates } from '../report/links.js';
import { REVIEW_SOURCES } from '../imports/reviews-data.js';
import { YOUTUBE_SOURCES } from '../imports/youtube-data.js';
import { SOCIAL_SOURCES } from '../imports/social-data.js';
import { REACH_SOURCES } from '../imports/reach-data.js';
import { KEYWORD_SOURCES } from '../imports/keywords-data.js';
import { KEYWORDS_GOOGLE_OTHER_SITE, KEYWORDS_GOOGLE_UNREADABLE, pagePlaces } from '../report/keywords.js';
import { TRENDS_SOURCES } from '../imports/trends-data.js';
import { TRENDS_UNREADABLE } from '../report/trends.js';
import { matchPages } from '../imports/match.js';
import { siteKey } from '../util/profile-site.js';
import { loadLogo } from './logo.js';
import { crawlOfRun } from './search-data.js';
import { MAX_PROGRESS_RUNS, progressRun, siteOf } from '../report/progress.js';

const FORMATS = /** @type {const} */ (['markdown', 'html']);
const FILE_FORMATS = /** @type {const} */ ({ markdown: 'md', html: 'html' });

/**
 * The first logo path that is set, with where it came from.
 * @param {string|undefined} fromArguments
 * @param {string|undefined} fromProfile
 * @param {string|undefined} fromSettings
 * @returns {{path: string, source: import('./logo.js').LogoSource}|null}
 */
function pickLogo(fromArguments, fromProfile, fromSettings) {
  if (fromArguments) return { path: fromArguments, source: 'arguments' };
  if (fromProfile) return { path: fromProfile, source: 'profile' };
  if (fromSettings) return { path: fromSettings, source: 'settings' };
  return null;
}

/**
 * The saved runs of the rendered run's site up to and including it, oldest
 * first: the newest `MAX_PROGRESS_RUNS` that can be read. A run that cannot be
 * read is counted and left out rather than failing the report.
 * @param {ToolDeps} deps
 * @param {string} projectDir
 * @param {import('../types.js').Run} run
 */
async function progressHistory(deps, projectDir, run) {
  const entries = await withStoreErrors(() => deps.listRuns(projectDir));
  const end = entries.findIndex((entry) => entry.run_id === run.run_id);
  const site = siteOf(run.start_url);
  const older = (end < 0 ? entries : entries.slice(0, end)).filter((entry) => siteOf(entry.start_url) === site);
  const runs = [progressRun(run)];
  let unreadable = 0;
  for (let i = older.length - 1; i >= 0 && runs.length < MAX_PROGRESS_RUNS; i--) {
    try {
      runs.unshift(progressRun(await deps.loadRun(projectDir, older[i].run_id)));
    } catch (error) {
      const code = /** @type {{code?: unknown}} */ (error).code;
      if (code !== 'RUN_CORRUPT' && code !== 'RUN_NOT_FOUND') throw error;
      unreadable += 1;
    }
  }
  return { runs, total: older.length + 1, unreadable };
}

/**
 * @param {ToolDeps} deps
 * @returns {ToolDef[]}
 */
export function reportTools(deps) {
  return [
    {
      name: 'report_render',
      title: 'Render the report',
      description:
        "Write the Markdown and/or HTML report of a saved run into the run's folder. Imported search data (search_data_import) fills the search " +
        'performance section and orders findings by impressions. Brand name and logo come from the ' +
        'arguments, then the profile, then SEEKWIDE_REPORT_BRAND and SEEKWIDE_REPORT_LOGO. The logo must be a PNG, JPEG, WebP or SVG image ' +
        'of at most 200 KB; a logo named by the profile must be inside the project folder.',
      inputSchema: {
        type: 'object',
        properties: {
          run_id: runRefSchema('Run id, "last" (default) or "previous".'),
          project_dir: PROJECT_DIR_SCHEMA,
          formats: { type: 'array', items: { type: 'string', enum: [...FORMATS] }, maxItems: FORMATS.length, description: 'Defaults to both.' },
          executive_summary: { type: 'string', maxLength: 4000, description: 'Summary written for the reader. Not scored.' },
          recommendations: {
            type: 'array',
            maxItems: 20,
            description: 'Suggestions shown in their own section. Not scored.',
            items: {
              type: 'object',
              properties: { title: { type: 'string', maxLength: 200 }, detail: { type: 'string', maxLength: 2000 } },
              required: ['title', 'detail'],
              additionalProperties: false,
            },
          },
          brand_name: { type: 'string', maxLength: 200, description: 'Shown as "Prepared by".' },
          logo_path: { type: 'string', maxLength: 4096, description: 'Logo file, absolute or relative to project_dir.' },
          progress: {
            type: 'boolean',
            description: `Add a "Progress over time" section: the scores and number of findings of up to ${MAX_PROGRESS_RUNS} saved audits of the same site (same host), oldest first, ending with the run rendered. Defaults to false.`,
          },
          compare_to: runRefSchema('Run id, or "previous" for the newest run older than the one rendered, to include a "changes since" section.'),
          search_data: {
            type: 'array',
            items: { type: 'string', enum: [...IMPORT_SOURCES, ...AI_SOURCES, ...LINK_SOURCES, ...REVIEW_SOURCES, ...YOUTUBE_SOURCES, ...SOCIAL_SOURCES, ...REACH_SOURCES, ...KEYWORD_SOURCES, ...TRENDS_SOURCES] },
            maxItems: IMPORT_SOURCES.length + AI_SOURCES.length + LINK_SOURCES.length + REVIEW_SOURCES.length + YOUTUBE_SOURCES.length + SOCIAL_SOURCES.length + REACH_SOURCES.length + KEYWORD_SOURCES.length + TRENDS_SOURCES.length,
            description: 'Imported search data, AI reports, Links report tables, Play reviews, YouTube Studio exports, social search terms, social reach exports, Bing keyword research and Google Trends related searches to show (search_data_import). Defaults to every source imported into the project; [] leaves them out.',
          },
        },
        additionalProperties: false,
      },
      async handler(args) {
        const projectDir = resolveProjectDir(args.project_dir, deps.defaultProjectDir);
        const run = await withStoreErrors(() => deps.loadRun(projectDir, args.run_id ?? 'last'));

        let comparison;
        if (args.compare_to !== undefined) {
          const base = await loadBaseRun(deps, projectDir, args.compare_to, run, 'Leave compare_to out, or pass another run id from runs_list.');
          if (base.run_id === run.run_id) {
            throw new ToolError(`compare_to names the run being rendered (${run.run_id}). Pass an older run id, or leave compare_to out.`);
          }
          comparison = deps.compareRuns(base, run);
        }

        const progress = args.progress === true ? await progressHistory(deps, projectDir, run) : null;

        const profile = await withStoreErrors(() => deps.readProfile(projectDir));
        const brandName = settingValue(args.brand_name) ?? settingValue(profile?.report?.brand_name) ?? settingValue(deps.env.SEEKWIDE_REPORT_BRAND);
        const logo = pickLogo(settingValue(args.logo_path), settingValue(profile?.report?.logo_path), settingValue(deps.env.SEEKWIDE_REPORT_LOGO));
        const logoDataUri = logo ? await loadLogo(logo, projectDir) : undefined;

        const named = args.search_data === undefined ? null : new Set(/** @type {string[]} */ (args.search_data));
        const sources = named === null ? [...IMPORT_SOURCES] : IMPORT_SOURCES.filter((source) => named.has(source));
        const search = [];
        // The brand's names count brand searches apart; the target queries are looked up in the export's queries.
        const terms = { brands: profile?.brand ? [profile.brand.name, ...(profile.brand.alternate_names ?? [])] : [], targets: profile?.target_queries ?? [] };
        for (const source of sources) {
          const data = await withStoreErrors(() => deps.loadSearchImport(projectDir, source));
          if (data === null) {
            if (args.search_data === undefined) continue;
            throw new ToolError(`No search data from ${source} was imported into this project. Import the export with search_data_import, or leave it out of search_data.`);
          }
          search.push({ data, match: matchPages(data, run, await crawlOfRun(deps, run)), terms });
        }

        const aiSearch = [];
        for (const source of named === null ? AI_SOURCES : AI_SOURCES.filter((item) => named.has(item))) {
          const data = await withStoreErrors(() => deps.loadAiImport(projectDir, source));
          if (data === null) {
            if (named === null) continue;
            throw new ToolError(`No AI report from ${source} was imported into this project. Import the export with search_data_import, or leave it out of search_data.`);
          }
          aiSearch.push(data);
        }
        const links = [];
        for (const source of named === null ? LINK_SOURCES : LINK_SOURCES.filter((item) => named.has(item))) {
          const data = await withStoreErrors(() => deps.loadLinkImport(projectDir, source));
          if (data === null) {
            if (named === null) continue;
            throw new ToolError(`No Links report table from ${source} was imported into this project. Import the export with search_data_import, or leave it out of search_data.`);
          }
          links.push({ data, states: data.targets.length > 0 ? linkStates(data, run, await crawlOfRun(deps, run)) : null });
        }
        let reviews = null;
        for (const source of named === null ? REVIEW_SOURCES : REVIEW_SOURCES.filter((item) => named.has(item))) {
          const data = await withStoreErrors(() => deps.loadReviewImport(projectDir, source));
          if (data === null) {
            if (named === null) continue;
            throw new ToolError(`No reviews report from ${source} was imported into this project. Import it with search_data_import, or leave it out of search_data.`);
          }
          reviews = { data, declared: (await withStoreErrors(() => deps.readProfile(projectDir)))?.apps?.android?.packages ?? null };
        }
        const youtube = [];
        for (const source of named === null ? YOUTUBE_SOURCES : YOUTUBE_SOURCES.filter((item) => named.has(item))) {
          const data = await withStoreErrors(() => deps.loadYoutubeImport(projectDir, source));
          if (data === null) {
            if (named === null) continue;
            throw new ToolError(`No YouTube Studio export from ${source} was imported into this project. Import it with search_data_import, or leave it out of search_data.`);
          }
          youtube.push(data);
        }
        let social = null;
        for (const source of named === null ? SOCIAL_SOURCES : SOCIAL_SOURCES.filter((item) => named.has(item))) {
          const data = await withStoreErrors(() => deps.loadSocialImport(projectDir, source));
          if (data === null) {
            if (named === null) continue;
            throw new ToolError(`No table of social search terms (${source}) was imported into this project. Import it with search_data_import, or leave it out of search_data.`);
          }
          social = data;
        }
        const reach = [];
        for (const source of named === null ? REACH_SOURCES : REACH_SOURCES.filter((item) => named.has(item))) {
          const data = await withStoreErrors(() => deps.loadReachImport(projectDir, source));
          if (data === null) {
            if (named === null) continue;
            throw new ToolError(`No export from ${source} was imported into this project. Import it with search_data_import, or leave it out of search_data.`);
          }
          reach.push(data);
        }
        let keywords = null;
        for (const source of named === null ? KEYWORD_SOURCES : KEYWORD_SOURCES.filter((item) => named.has(item))) {
          const data = await withStoreErrors(() => deps.loadKeywordImport(projectDir, source));
          if (data === null) {
            if (named === null) continue;
            throw new ToolError(`No Keyword Research export (${source}) was imported into this project. Import it with search_data_import, or leave it out of search_data.`);
          }
          // Compared with the site-wide Search Console import of this site and the crawl, whichever sources the report shows.
          const crawl = await crawlOfRun(deps, run);
          let google = search.find((entry) => entry.data.source === 'google_search_console')?.data ?? null;
          let googleNote = null;
          if (google === null) {
            try {
              google = await deps.loadSearchImport(projectDir, 'google_search_console');
            } catch {
              // A damaged import must not stop the report: the part says the comparison was not made.
              googleNote = KEYWORDS_GOOGLE_UNREADABLE;
            }
          }
          // Another site's export is not compared, as the keyword checks do not use it: none of its pages is on the
          // audited site or its deployed address, by `siteKey` as `profileSite` reads the profile's site.
          const own = new Set([run.site_origin, run.start_url, run.repo?.deployed_origin, crawl?.options.deployed_origin].filter((value) => typeof value === 'string').map((value) => siteKey(/** @type {string} */ (value))));
          if (google !== null && google.queries.length > 0 && !google.pages.some((page) => own.has(siteKey(page.url)))) {
            google = null;
            googleNote = KEYWORDS_GOOGLE_OTHER_SITE;
          }
          keywords = { data, google, googleNote, places: crawl === null ? null : pagePlaces(crawl) };
        }
        /** @type {{data: import('../imports/trends-record.js').TrendsImport|null, note: string|null}|null} */
        let trends = null;
        for (const source of named === null ? TRENDS_SOURCES : TRENDS_SOURCES.filter((item) => named.has(item))) {
          let data = null;
          try {
            data = await deps.loadTrendsImport(projectDir);
          } catch (error) {
            // A damaged import must not stop the report: the part says it was left out.
            const code = /** @type {{code?: unknown}} */ (error)?.code;
            if (code !== 'IMPORT_CORRUPT' && code !== 'STORE_FILE_TOO_LARGE') await withStoreErrors(() => Promise.reject(error));
            trends = { data: null, note: TRENDS_UNREADABLE };
            continue;
          }
          if (data === null) {
            if (named === null) continue;
            throw new ToolError(`No Google Trends related searches (${source}) were imported into this project. Import them with search_data_import, or leave them out of search_data.`);
          }
          trends = { data, note: null };
        }
        const logs = await withStoreErrors(() => deps.loadLogImport(projectDir));

        const options = {
          ...(args.executive_summary !== undefined ? { executiveSummary: args.executive_summary } : {}),
          ...(args.recommendations !== undefined ? { recommendations: args.recommendations } : {}),
          ...(brandName ? { brandName } : {}),
          ...(logoDataUri ? { logoDataUri } : {}),
          ...(comparison ? { comparison } : {}),
          ...(search.length > 0 ? { search } : {}),
          ...(logs !== null ? { logs } : {}),
          ...(aiSearch.length > 0 ? { aiSearch } : {}),
          ...(links.length > 0 ? { links } : {}),
          ...(reviews !== null ? { reviews } : {}),
          ...(youtube.length > 0 ? { youtube } : {}),
          ...(social !== null ? { social } : {}),
          ...(reach.length > 0 ? { reach } : {}),
          ...(keywords !== null ? { keywords } : {}),
          ...(trends !== null ? { trends } : {}),
          ...(progress !== null ? { progress } : {}),
        };

        const formats = args.formats && args.formats.length > 0 ? [...new Set(/** @type {('markdown'|'html')[]} */ (args.formats))] : [...FORMATS];
        /** @type {Record<string, string>} */
        const files = {};
        /** @type {Record<string, number>} */
        const bytes = {};
        const paths = await withStoreErrors(() => deps.projectPaths(projectDir));
        for (const format of formats) {
          let content;
          try {
            content = format === 'markdown' ? deps.renderMarkdown(run, options) : deps.renderHtml(run, options);
          } catch (error) {
            if (!(error instanceof InputError)) throw error;
            throw new ToolError(`The ${format} report could not be rendered: ${error.message} Fix the arguments and call report_render again.`);
          }
          const file = await withStoreErrors(() => paths.reportFile(run.run_id, FILE_FORMATS[format]));
          // Created when missing; a folder on the way that is a symbolic link is refused, so no report lands outside the project.
          await withStoreErrors(() => ensureRunDir(paths, run.run_id));
          await writeFileAtomic(file, content);
          files[format] = file;
          bytes[format] = Buffer.byteLength(content, 'utf8');
        }
        return { run_id: run.run_id, files, bytes, search_data: [...search.map((entry) => entry.data.source), ...aiSearch.map((data) => data.source), ...links.map((entry) => entry.data.source), ...(reviews === null ? [] : [reviews.data.source]), ...youtube.map((data) => data.source), ...(social === null ? [] : [social.source]), ...reach.map((data) => data.source), ...(keywords === null ? [] : [keywords.data.source]), ...(trends?.data ? [trends.data.source] : [])], server_logs: logs !== null, ...(progress !== null ? { progress_runs: progress.runs.length } : {}) };
      },
    },
  ];
}
