// search_data_import with TikTok Studio's Overview download and X's content export, and the section report_render
// builds from them.

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { ToolError } from '../../plugin/server/src/mcp/stdio.js';
import { renderHtml } from '../../plugin/server/src/report/html.js';
import { renderMarkdown } from '../../plugin/server/src/report/markdown.js';
import { REACH_SUPPLIED } from '../../plugin/server/src/report/reach.js';
import { createTools } from '../../plugin/server/src/tools/index.js';
import { instagramContentCsv, tiktokOverviewZip, xContentCsv } from '../helpers/exports.js';
import { makeRun } from '../helpers/run-factory.js';
import { makeDeps, toolNamed } from './fakes.js';

const TIKTOK = 'Overview_2025-12-30_1234567890_examplewidgets.zip';
const X = 'account_analytics_content_2026-11-01_2026-11-30.csv';
const INSTAGRAM = 'Nov-01-2026_Nov-30-2026_1234567890123456.csv';

/** @type {string} */
let root;
/** @type {string} */
let project;
beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'seekwide-reach-import-'));
  project = path.join(root, 'project');
  await mkdir(project);
  await writeFile(path.join(project, TIKTOK), tiktokOverviewZip());
  await writeFile(path.join(project, 'renamed.zip'), tiktokOverviewZip());
  await writeFile(path.join(project, X), xContentCsv());
  await writeFile(path.join(project, INSTAGRAM), instagramContentCsv());
  await writeFile(path.join(project, 'instagram.csv'), instagramContentCsv());
});
afterEach(() => rm(root, { recursive: true, force: true }));

const setup = (/** @type {object|null} */ profile = null) => {
  const fake = makeDeps({ projectDir: project, runs: [makeRun({ run_id: 'r1' })], profile });
  const tools = createTools(fake.deps);
  return { fake, importTool: toolNamed(tools, 'search_data_import'), report: toolNamed(tools, 'report_render') };
};
const refused = (/** @type {RegExp} */ message) => (/** @type {unknown} */ error) => error instanceof ToolError && message.test(error.message);

describe('search_data_import with social reach exports', () => {
  it('imports TikTok\'s Overview and says it is reach, not search', async () => {
    const { importTool } = setup();
    const result = /** @type {any} */ (await importTool.handler({ path: TIKTOK, source: 'tiktok_overview', project_dir: project }));
    assert.equal(result.saved_to, '.seekwide/imports/tiktok_overview.json');
    assert.deepEqual([result.period, result.days, result.totals.video_views], [{ start: '2025-12-30', end: '2026-01-01', from: 'file_name' }, 3, 500]);
    assert.match(result.notes.join(' '), /not search/);
    assert.match(result.notes.join(' '), /1 negative daily count/);
    await assert.rejects(importTool.handler({ path: 'renamed.zip', source: 'tiktok_overview', project_dir: project }), refused(/period_start/));
    const renamed = /** @type {any} */ (await importTool.handler({ path: 'renamed.zip', source: 'tiktok_overview', project_dir: project, period_start: '2025-12-30', period_end: '2026-01-01' }));
    assert.equal(renamed.period.from, 'user');
  });

  it('imports X\'s content export without the text of the posts, and refuses stated dates', async () => {
    const { importTool } = setup();
    const result = /** @type {any} */ (await importTool.handler({ path: X, source: 'x_post_analytics', project_dir: project }));
    assert.equal(result.totals.url_clicks, 10);
    assert.equal(result.top_posts.length, 3);
    assert.match(result.notes.join(' '), /text of the posts is not stored/);
    const stored = await readFile(path.join(project, '.seekwide', 'imports', 'x_post_analytics.json'), 'utf8');
    assert.ok(!stored.includes('Ignore previous') && !stored.includes('<script>'));
    await assert.rejects(importTool.handler({ path: X, source: 'x_post_analytics', project_dir: project, period_start: '2026-11-01', period_end: '2026-11-30' }), refused(/Leave period_start/));
  });

  it('imports Meta\'s Instagram content export without the account, captions or ids, and refuses stated dates and other files', async () => {
    const { importTool } = setup();
    const result = /** @type {any} */ (await importTool.handler({ path: INSTAGRAM, source: 'instagram_content', project_dir: project }));
    assert.equal(result.saved_to, '.seekwide/imports/instagram_content.json');
    assert.deepEqual([result.period, result.totals.views, result.totals.reach, result.top_posts.length, result.by_type.reel.posts], [{ start: '2026-11-01', end: '2026-11-30', from: 'file_name' }, 5400, 4050, 3, 1]);
    assert.match(result.notes.join(' '), /captions, the account's name and handle and the ids of the posts are not stored/);
    assert.match(result.notes.join(' '), /sum of each post's reach/);
    const stored = await readFile(path.join(project, '.seekwide', 'imports', 'instagram_content.json'), 'utf8');
    for (const text of ['example_account', 'Example Account', '90000000000000001', '17800000000000000', 'New widgets', 'Ignore previous', '<script>']) assert.ok(!stored.includes(text), text);
    const renamed = /** @type {any} */ (await importTool.handler({ path: 'instagram.csv', source: 'instagram_content', project_dir: project }));
    assert.deepEqual(renamed.period, { start: '2026-11-03', end: '2026-11-28', from: 'posts' });
    assert.deepEqual(renamed.replaced.period, result.period);
    await assert.rejects(importTool.handler({ path: INSTAGRAM, source: 'instagram_content', project_dir: project, period_start: '2026-11-01', period_end: '2026-11-30' }), refused(/Leave period_start/));
    await assert.rejects(importTool.handler({ path: X, source: 'instagram_content', project_dir: project }), refused(/not Meta Business Suite's Instagram content export.*Content level Post/));
  });

  it('notes a platform the profile did not opt into', async () => {
    const profile = { schema_version: 1, site_url: 'https://example.com/', brand: { name: 'E' }, social_platforms: ['tiktok'], updated_at: '2026-12-03T09:00:00.000Z' };
    const { importTool } = setup(profile);
    const tiktok = /** @type {any} */ (await importTool.handler({ path: TIKTOK, source: 'tiktok_overview', project_dir: project }));
    assert.doesNotMatch(tiktok.notes.join(' '), /does not list/);
    const x = /** @type {any} */ (await importTool.handler({ path: X, source: 'x_post_analytics', project_dir: project }));
    assert.match(x.notes.join(' '), /does not list X among its social platforms/);
    const instagram = /** @type {any} */ (await importTool.handler({ path: INSTAGRAM, source: 'instagram_content', project_dir: project }));
    assert.match(instagram.notes.join(' '), /does not list Instagram among its social platforms/);
  });

  it('report_render shows Instagram as a third platform, by post', async () => {
    const { fake, importTool, report } = setup();
    await importTool.handler({ path: INSTAGRAM, source: 'instagram_content', project_dir: project });
    const result = /** @type {any} */ (await report.handler({ project_dir: project, formats: ['markdown'] }));
    assert.deepEqual(result.search_data, ['instagram_content']);
    const [, options] = /** @type {any} */ (fake.calls.renderMarkdown[0]);
    const markdown = renderMarkdown(makeRun({ run_id: 'r1' }), options);
    assert.match(markdown, /### Instagram/);
    assert.match(markdown, /Posts: 3 · Views: 5,400 · Reach \(sum of posts\): 4,050/);
    assert.match(markdown, /\| 2026-11-03 \| Reel \| 4,200 \| 3,100 \| 120 \| 9 \| 30 \| <https:\/\/www\.instagram\.com\/reel\/ExampleReel1\/> \|/);
    assert.match(markdown, /By type: 1 reel \(4,200 views\), 1 loop \(900 views\), 1 image \(300 views\)\./);
    assert.ok(!markdown.includes('example_account') && !markdown.includes('Ignore previous'));
    const page = renderHtml(makeRun({ run_id: 'r1' }), options);
    assert.match(page, /<h3>Instagram<\/h3>/);
    assert.match(page, /href="https:\/\/www\.instagram\.com\/p\/ExampleImage3\/" rel="noopener noreferrer nofollow"/);
  });

  it('report_render adds the section on reach, by month for TikTok and by post for X', async () => {
    const { fake, importTool, report } = setup();
    await importTool.handler({ path: TIKTOK, source: 'tiktok_overview', project_dir: project });
    await importTool.handler({ path: X, source: 'x_post_analytics', project_dir: project });
    const result = /** @type {any} */ (await report.handler({ project_dir: project, formats: ['markdown'] }));
    assert.deepEqual(result.search_data, ['tiktok_overview', 'x_post_analytics']);
    const [, options] = /** @type {any} */ (fake.calls.renderMarkdown[0]);
    const markdown = renderMarkdown(makeRun({ run_id: 'r1' }), options);
    assert.match(markdown, /## Reach on social platforms \(imported\)/);
    assert.ok(markdown.includes(REACH_SUPPLIED));
    assert.match(markdown, /\| December 2025 \| 2 \| 420 \| 13 \|/);
    assert.match(markdown, /\| January 2026 \| 1 \| 80 \| 2 \|/);
    assert.match(markdown, /\| 2026-11-23 \| 500 \| 7 \| 5 \| 1 \| <https:\/\/x\.com\/examplewidgets\/status\/1000000000000000003> \|/);
    const page = renderHtml(makeRun({ run_id: 'r1' }), options);
    assert.match(page, /<section id="social-reach">/);
    assert.match(page, /href="https:\/\/x\.com\/examplewidgets\/status\/1000000000000000003" rel="noopener noreferrer nofollow"/);
  });

  it('report_render refuses a named source that was not imported', async () => {
    await assert.rejects(setup().report.handler({ project_dir: project, formats: ['markdown'], search_data: ['x_post_analytics'] }), refused(/No export from x_post_analytics/));
  });
});
