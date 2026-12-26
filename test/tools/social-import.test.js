// search_data_import with a table of social search terms the user filled in, and the section report_render builds from it.

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { ToolError } from '../../plugin/server/src/mcp/stdio.js';
import { TEMPLATE_HEADER } from '../../plugin/server/src/imports/social-data.js';
import { renderHtml } from '../../plugin/server/src/report/html.js';
import { renderMarkdown } from '../../plugin/server/src/report/markdown.js';
import { SOCIAL_SUPPLIED, SOCIAL_TERMS_LISTED } from '../../plugin/server/src/report/social.js';
import { createTools } from '../../plugin/server/src/tools/index.js';
import { csv } from '../helpers/exports.js';
import { makeRun } from '../helpers/run-factory.js';
import { makeDeps, toolNamed } from './fakes.js';

const HEADER = TEMPLATE_HEADER.split(',');
const TERMS = csv(HEADER, [
  ['TikTok', 'dried apricots', '1200', ''],
  ['TikTok', 'malatya apricot', '', '12.5'],
  ['TikTok', 'malatya apricot', '', '20'],
  ['Pinterest', 'healthy <b>snacks</b>', '40', ''],
]);

/** @type {string} */
let root;
/** @type {string} */
let project;
beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'seekwide-social-import-'));
  project = path.join(root, 'project');
  await mkdir(project);
  await writeFile(path.join(project, 'social.csv'), TERMS);
});
afterEach(() => rm(root, { recursive: true, force: true }));

const setup = (/** @type {object|null} */ profile = null) => {
  const fake = makeDeps({ projectDir: project, runs: [makeRun({ run_id: 'r1' })], profile });
  const tools = createTools(fake.deps);
  return { fake, importTool: toolNamed(tools, 'search_data_import'), report: toolNamed(tools, 'report_render') };
};
const refused = (/** @type {RegExp} */ message) => (/** @type {unknown} */ error) => error instanceof ToolError && message.test(error.message);

describe('search_data_import with social search terms', () => {
  it('imports the table, records the stated period and says the figures were entered by the user', async () => {
    const { importTool } = setup();
    const result = /** @type {any} */ (await importTool.handler({ path: 'social.csv', source: 'social_search_terms', project_dir: project, period_start: '2026-11-01', period_end: '2026-11-30' }));
    assert.equal(result.saved_to, '.seekwide/imports/social_search_terms.json');
    assert.deepEqual(result.period, { start: '2026-11-01', end: '2026-11-30' });
    assert.deepEqual(result.platforms, [
      { platform: 'tiktok', terms: 2, top: [{ term: 'dried apricots', views: 1200, share: null }, { term: 'malatya apricot', views: null, share: null }] },
      { platform: 'pinterest', terms: 1, top: [{ term: 'healthy <b>snacks</b>', views: 40, share: null }] },
    ]);
    const notes = result.notes.join(' ');
    assert.match(notes, /entered by the user/);
    assert.match(notes, /not on the web/);
    assert.match(notes, /1 row repeated a term .* was combined/);
    assert.doesNotMatch(notes, /No period was given/);
    const stored = JSON.parse(await readFile(path.join(project, '.seekwide', 'imports', 'social_search_terms.json'), 'utf8'));
    assert.equal(stored.source, 'social_search_terms');
  });

  it('asks for the period when none was given, and replaces the earlier import', async () => {
    const { importTool } = setup();
    await importTool.handler({ path: 'social.csv', source: 'social_search_terms', project_dir: project });
    const again = /** @type {any} */ (await importTool.handler({ path: 'social.csv', source: 'social_search_terms', project_dir: project }));
    assert.equal(again.period, null);
    assert.match(again.notes.join(' '), /No period was given/);
    assert.equal(typeof again.replaced?.imported_at, 'string');
    await assert.rejects(importTool.handler({ path: 'social.csv', source: 'social_search_terms', project_dir: project, period_start: '2026-11-01' }), refused(/go together/));
  });

  it('notes the platforms the profile did not opt into, and none when it has no list', async () => {
    const base = { schema_version: 1, site_url: 'https://example.com/', brand: { name: 'E' }, updated_at: '2026-12-03T09:00:00.000Z' };
    const result = /** @type {any} */ (await setup({ ...base, social_platforms: ['tiktok'] }).importTool.handler({ path: 'social.csv', source: 'social_search_terms', project_dir: project }));
    assert.match(result.notes.join(' '), /does not list Pinterest among its social platforms/);
    const open = /** @type {any} */ (await setup(base).importTool.handler({ path: 'social.csv', source: 'social_search_terms', project_dir: project }));
    assert.doesNotMatch(open.notes.join(' '), /social platforms\./);
  });

  it('passes on what to make when the file is not the template', async () => {
    const { importTool } = setup();
    await writeFile(path.join(project, 'other.csv'), csv(['Query', 'Clicks'], [['a', '1']]));
    await assert.rejects(importTool.handler({ path: 'other.csv', source: 'social_search_terms', project_dir: project }), refused(/Platform,Search term,Views,Share \(%\)/));
  });

  it('report_render adds the section, escapes the terms, and lists only the first terms of a long table', async () => {
    const { fake, importTool, report } = setup();
    await writeFile(path.join(project, 'long.csv'), csv(HEADER, [
      ...Array.from({ length: SOCIAL_TERMS_LISTED + 5 }, (_, i) => ['TikTok', `term ${String(i).padStart(2, '0')}`, String(100 - i), '']),
      ['Pinterest', 'healthy <b>snacks</b>', '40', ''],
    ]));
    await importTool.handler({ path: 'long.csv', source: 'social_search_terms', project_dir: project, period_start: '2026-11-01', period_end: '2026-11-30' });
    const result = /** @type {any} */ (await report.handler({ project_dir: project, formats: ['markdown'] }));
    assert.deepEqual(result.search_data, ['social_search_terms']);
    const [, options] = /** @type {any} */ (fake.calls.renderMarkdown[0]);
    const markdown = renderMarkdown(makeRun({ run_id: 'r1' }), options);
    assert.match(markdown, /## Search on social platforms \(entered by the user\)/);
    assert.ok(markdown.includes(SOCIAL_SUPPLIED));
    assert.match(markdown, /### TikTok[\s\S]*### Pinterest/);
    assert.match(markdown, /Search terms: 30 · Views from these terms: 2,565/);
    assert.match(markdown, /\| `term 00` \| 100 \| — \|/);
    assert.doesNotMatch(markdown, /term 25/);
    assert.match(markdown, /The first 25 of 30 terms are listed/);
    assert.match(markdown, /\*\*Period:\*\* 2026-11-01 to 2026-11-30/);
    const page = renderHtml(makeRun({ run_id: 'r1' }), options);
    assert.match(page, /<section id="search-on-social">/);
    assert.ok(page.includes('healthy &lt;b&gt;snacks&lt;/b&gt;'));
    assert.ok(!page.includes('<b>snacks</b>'));
  });

  it('report_render refuses a named source that was not imported, and leaves the section out otherwise', async () => {
    const { fake, report } = setup();
    await assert.rejects(report.handler({ project_dir: project, formats: ['markdown'], search_data: ['social_search_terms'] }), refused(/No table of social search terms/));
    const result = /** @type {any} */ (await report.handler({ project_dir: project, formats: ['markdown'] }));
    assert.deepEqual(result.search_data, []);
    const [, options] = /** @type {any} */ (fake.calls.renderMarkdown.at(-1));
    assert.doesNotMatch(renderMarkdown(makeRun({ run_id: 'r1' }), options), /Search on social platforms/);
  });
});
