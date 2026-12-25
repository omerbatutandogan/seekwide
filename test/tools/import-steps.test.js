// What every kind of import has in common: how an earlier import is replaced, how a report finds the stored ones, and
// what both say when that does not work. One row per source; what a kind says about its own figures is tested beside it.

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rename, rm, symlink, truncate, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { ToolError } from '../../plugin/server/src/mcp/stdio.js';
import { KEYWORDS_GOOGLE_OTHER_SITE } from '../../plugin/server/src/report/keywords.js';
import { createTools } from '../../plugin/server/src/tools/index.js';
import * as exports from '../helpers/exports.js';
import { makeCrawl, makePage } from '../helpers/factories.js';
import { makeRun } from '../helpers/run-factory.js';
import { NOW, makeDeps, toolNamed } from './fakes.js';

const EXPORT_AGAIN = 'was imported into this project. Import the export with search_data_import, or leave it out of search_data.';
const IMPORT_IT = 'was imported into this project. Import it with search_data_import, or leave it out of search_data.';
/**
 * Source, the file name of its export, the export, and what report_render says when the source is named but was never
 * imported. In the order of the report, which is the order of `search_data` in the result of report_render.
 * @type {[string, string, string|Buffer, string][]}
 */
const KINDS = [
  ['google_search_console', 'gsc.zip', exports.googleZipEnglish(), `No search data from google_search_console ${EXPORT_AGAIN}`],
  ['bing_webmaster_tools', 'bing.csv', exports.bingPagesCsv(), `No search data from bing_webmaster_tools ${EXPORT_AGAIN}`],
  ['google_search_console_ai', 'ai.zip', exports.googleAiZip(), `No AI report from google_search_console_ai ${EXPORT_AGAIN}`],
  ['bing_ai_performance', 'ai.csv', exports.bingAiOverviewCsv(), `No AI report from bing_ai_performance ${EXPORT_AGAIN}`],
  ['bing_ai_pages', 'ai-pages.csv', exports.bingAiPagesCsv(), `No AI report from bing_ai_pages ${EXPORT_AGAIN}`],
  ['google_search_console_links', 'links.csv', exports.googleTopLinkedCsv(), `No Links report table from google_search_console_links ${EXPORT_AGAIN}`],
  ['google_search_console_latest_links', 'latest.csv', exports.googleLatestLinksCsv(), `No Links report table from google_search_console_latest_links ${EXPORT_AGAIN}`],
  ['google_play_reviews', 'reviews.csv', exports.playReviewsOctober(), `No reviews report from google_play_reviews ${IMPORT_IT}`],
  ['youtube_search_terms', 'terms.zip', exports.youtubeSearchTermsZip(), `No YouTube Studio export from youtube_search_terms ${IMPORT_IT}`],
  ['youtube_traffic_sources', 'sources.zip', exports.youtubeTrafficSourcesZip(), `No YouTube Studio export from youtube_traffic_sources ${IMPORT_IT}`],
  ['social_search_terms', 'social.csv', exports.csv(['Platform', 'Search term', 'Views', 'Share (%)'], [['TikTok', 'shoes', '5', '1']]), `No table of social search terms (social_search_terms) ${IMPORT_IT}`],
  ['tiktok_overview', 'Overview_2025-12-30_1234567890_examplewidgets.zip', exports.tiktokOverviewZip(), `No export from tiktok_overview ${IMPORT_IT}`],
  ['x_post_analytics', 'account_analytics_content_2026-11-01_2026-11-30.csv', exports.xContentCsv(), `No export from x_post_analytics ${IMPORT_IT}`],
  ['instagram_content', 'Nov-01-2026_Nov-30-2026_1234567890123456.csv', exports.instagramContentCsv(), `No export from instagram_content ${IMPORT_IT}`],
  ['bing_keyword_research', 'keywords.csv', exports.bingKeywordResearchDownload(), `No Keyword Research export (bing_keyword_research) ${IMPORT_IT}`],
  ['google_trends_related', exports.trendsFileName('top'), exports.googleTrendsRelatedDownload(),
    'No Google Trends related searches (google_trends_related) were imported into this project. Import them with search_data_import, or leave them out of search_data.'],
];
const ALL = KINDS.map(([source]) => source);
const EXPORT_FILE = Object.fromEntries(KINDS.map(([source, name]) => [source, name]));

/** @type {string} */
let project;
beforeEach(async () => {
  project = await mkdtemp(path.join(os.tmpdir(), 'seekwide-import-steps-'));
  await mkdir(path.join(project, 'other'));
  for (const [, name, data] of KINDS) await writeFile(path.join(project, name), data);
});
afterEach(() => rm(project, { recursive: true, force: true }));

/** By default the project has an audit of the site the exports are of. @param {Parameters<typeof makeDeps>[0]} [seed] */
function setup(seed) {
  const fake = makeDeps({ projectDir: project, runs: [makeRun({ run_id: 'r1', crawl: { id: 'c-1' } })], results: [makeCrawl({ id: 'c-1', pages: [makePage({ url: `${exports.SITE}/` })] })], ...seed });
  const tools = createTools(fake.deps);
  const call = (/** @type {string} */ name, /** @type {object} */ args) => /** @type {Promise<any>} */ (toolNamed(tools, name).handler(args));
  return {
    fake,
    importIt: (/** @type {string} */ source, more = {}) => call('search_data_import', { source, path: EXPORT_FILE[source], ...more }),
    render: (/** @type {string[]|undefined} */ sources) => call('report_render', { formats: ['markdown'], ...(sources ? { search_data: sources } : {}) }),
    /** The options the last report was rendered with. */
    rendered: () => /** @type {any} */ (fake.calls.renderMarkdown.at(-1))[1],
  };
}

const storeFile = (/** @type {string} */ source) => path.join(project, '.seekwide', 'imports', `${source}.json`);
/** Move a stored import elsewhere in the project and put a symbolic link to it in its place. @param {string} source */
async function replaceByLink(source) {
  const target = path.join(project, 'other', 'target.json');
  await rename(storeFile(source), target);
  await symlink(target, storeFile(source));
  return target;
}

const says = (/** @type {string} */ message) => (/** @type {unknown} */ error) => error instanceof ToolError && error.message === message;
const mentions = (/** @type {string} */ words) => (/** @type {unknown} */ error) => error instanceof ToolError && error.message.includes(words);

describe('every kind of import', () => {
  for (const [source, , , notImported] of KINDS) {
    it(`${source}: replaces a damaged and a too large earlier import with a note, and stops at a link before it writes`, async () => {
      const { importIt, render } = setup();
      await assert.rejects(render([source]), says(notImported));
      assert.equal((await importIt(source)).replaced, null);
      const good = await readFile(storeFile(source), 'utf8');
      const again = await importIt(source);
      assert.equal(again.replaced.imported_at, NOW.toISOString());
      assert.doesNotMatch(again.notes.join(' '), /could not be read/);
      for (const harm of [() => writeFile(storeFile(source), '{}'), () => truncate(storeFile(source), 200 * 1024 * 1024)]) {
        await harm();
        const result = await importIt(source);
        assert.equal(result.replaced, null);
        assert.match(result.notes[0], /^The earlier .*import.* could not be read, so it was replaced/);
        assert.equal(await readFile(storeFile(source), 'utf8'), good);
      }
      const target = await replaceByLink(source);
      await assert.rejects(importIt(source), mentions('symbolic link'));
      assert.equal(await readFile(target, 'utf8'), good);
    });
  }

  it('a fault of the program while a file is read is not told as a fault of the file', async () => {
    const { fake, importIt } = setup();
    const fault = new RangeError('the clock stopped');
    fake.deps.now = () => { throw fault; };
    await assert.rejects(importIt('bing_keyword_research'), (error) => error === fault);
    await assert.rejects(importIt('bing_webmaster_tools'), (error) => error === fault);
  });

  it('google_search_console_links: the audit a call names must be saved, whichever others are', async () => {
    await assert.rejects(setup().importIt('google_search_console_links', { run_id: 'r9' }), mentions('Run r9 was not found.'));
  });
});

describe('the imports a report shows', () => {
  it('are all the stored ones by default, in the order of the report, and only those named otherwise', async () => {
    const { importIt, render } = setup();
    for (const source of ALL.toReversed()) await importIt(source);
    assert.deepEqual((await render(undefined)).search_data, ALL);
    const everySecond = ALL.filter((_, i) => i % 2 === 1);
    assert.deepEqual((await render(everySecond.toReversed())).search_data, everySecond);
    assert.deepEqual((await render([])).search_data, []);
  });

  it('the first import in the order of the report decides the error, and the log import comes last', async () => {
    const { importIt, render } = setup();
    for (const [source, , , notImported] of KINDS) {
      await assert.rejects(render(ALL), says(notImported));
      await importIt(source);
    }
    // From the last to the first, so that every file damaged before stands behind the one the error must name.
    const stopAReport = ALL.filter((source) => source !== 'google_trends_related');
    for (const source of ['server_logs', ...stopAReport.toReversed()]) {
      await writeFile(storeFile(source), '{');
      await assert.rejects(render(ALL), mentions(`.seekwide/imports/${source}.json is damaged`));
    }
  });

  it('stop it at a link in place of the Google Trends import, although a damaged one does not', async () => {
    const { fake, importIt, render } = setup();
    await importIt('google_trends_related');
    await replaceByLink('google_trends_related');
    await assert.rejects(render(undefined), mentions('symbolic link'));
    assert.equal(fake.calls.renderMarkdown, undefined);
  });

  it('read the crawl behind the audit once, and not at all when no part needs it', async () => {
    const { fake, importIt, render } = setup();
    for (const source of ALL) await importIt(source);
    let reads = 0;
    const { result } = fake.deps.crawlManager;
    fake.deps.crawlManager.result = (/** @type {string} */ id) => { reads += 1; return result(id); };
    await render(['google_play_reviews', 'google_search_console_latest_links', 'google_trends_related', 'x_post_analytics']);
    assert.equal(reads, 0);
    await render(['google_search_console_links']);
    assert.equal(reads, 1);
    await render(ALL);
    assert.equal(reads, 2);
  });

  it('take the names of the brand, the target queries and the declared Android apps from the profile', async () => {
    const { importIt, render, rendered } = setup({ profile: {
      brand: { name: 'Example Widgets', alternate_names: ['ExWi', 'Widgets of Example'] },
      target_queries: ['garden hose', 'hose reel'],
      apps: { android: { packages: ['test.example.shop', 'test.example.trade'] } },
    } });
    await importIt('google_search_console');
    await importIt('google_play_reviews');
    await render(undefined);
    assert.deepEqual(rendered().search[0].terms, { brands: ['Example Widgets', 'ExWi', 'Widgets of Example'], targets: ['garden hose', 'hose reel'] });
    assert.deepEqual(rendered().reviews.declared, ['test.example.shop', 'test.example.trade']);
  });
});

describe('the keywords in the report of a local site', () => {
  const LOCAL = 'http://localhost:3000';
  beforeEach(() => writeFile(path.join(project, 'no-queries.csv'), exports.csv(['Top pages', 'Clicks', 'Impressions', 'CTR', 'Position'], [[`${exports.SITE}/`, 1, 2, '50%', 1]])));

  /** What is tested, the deployed address the run names, the one its crawl names, the Search Console export, and the note when it is not compared. @type {[string, string|undefined, string|undefined, string, string|null][]} */
  const cases = [
    ['are compared with the Search Console import of the address the audit says the project is deployed at', exports.SITE, undefined, 'gsc.zip', null],
    ['are compared with that import when only the crawl says the address', undefined, exports.SITE, 'gsc.zip', null],
    ['are not compared with the import of a site that nothing connects with this one', undefined, undefined, 'gsc.zip', KEYWORDS_GOOGLE_OTHER_SITE],
    ['get no note about another site from an import without queries, which has nothing to compare', undefined, undefined, 'no-queries.csv', null],
  ];
  for (const [name, ofRun, ofCrawl, file, note] of cases) {
    it(name, async () => {
      const site = { start_url: `${LOCAL}/`, site_origin: LOCAL };
      const { importIt, render, rendered } = setup({
        runs: [makeRun({ ...site, run_id: 'r1', crawl: { id: 'c-1' }, repo: /** @type {any} */ ({ deployed_origin: ofRun }) })],
        results: [makeCrawl({ ...site, id: 'c-1', pages: [makePage({ url: `${LOCAL}/` })], options: { ...makeCrawl().options, local: true, deployed_origin: ofCrawl } })],
      });
      await importIt('google_search_console', { path: file });
      await importIt('bing_keyword_research');
      await render(['bing_keyword_research']);
      const stored = JSON.parse(await readFile(storeFile('google_search_console'), 'utf8'));
      const { google, googleNote } = rendered().keywords;
      assert.deepEqual({ google, googleNote }, { google: note === null ? stored : null, googleNote: note });
    });
  }
});
