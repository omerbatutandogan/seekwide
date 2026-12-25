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
import { REVIEW_SOURCES } from '../imports/reviews-data.js';
import { YOUTUBE_SOURCES } from '../imports/youtube-data.js';
import { SOCIAL_SOURCES } from '../imports/social-data.js';
import { REACH_SOURCES } from '../imports/reach-data.js';
import { KEYWORD_SOURCES } from '../imports/keywords-data.js';
import { TRENDS_SOURCES } from '../imports/trends-data.js';
import { loadLogo } from './logo.js';
import { reportImports, shownSources } from './report-imports.js';
import { MAX_PROGRESS_RUNS, progressRun, siteOf } from '../report/progress.js';

const FORMATS = /** @type {const} */ (['markdown', 'html']);
const FILE_FORMATS = /** @type {const} */ ({ markdown: 'md', html: 'html' });

/** Advice of its own for a damaged log import: log_import replaces it, not search_data_import, and `search_data` does not leave it out. */
const DAMAGED_LOG_IMPORT = {
  IMPORT_CORRUPT: 'Import the access logs again with log_import, which replaces the file. If the logs are gone, the user can delete the file to render the report without them.',
};

/**
 * The options that say something: one that is undefined, null or an empty list is left out.
 * @param {Record<string, unknown>} options
 */
function withoutAbsent(options) {
  const isAbsent = (/** @type {unknown} */ value) => value === undefined || value === null || (Array.isArray(value) && value.length === 0);
  return Object.fromEntries(Object.entries(options).filter(([, value]) => !isAbsent(value)));
}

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

        const imports = await reportImports(deps, projectDir, run, profile, args.search_data);
        const logs = await withStoreErrors(() => deps.loadLogImport(projectDir), DAMAGED_LOG_IMPORT);

        const options = withoutAbsent({
          executiveSummary: args.executive_summary, recommendations: args.recommendations, brandName, logoDataUri,
          comparison, ...imports, logs, progress,
        });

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
        return { run_id: run.run_id, files, bytes, search_data: shownSources(imports), server_logs: logs !== null, ...(progress !== null ? { progress_runs: progress.runs.length } : {}) };
      },
    },
  ];
}
