// The layout of the imported-data sections and of the printed report: structure the screenshots and the
// Firefox and Chrome PDFs of a run with every import were checked against (docs/ARCHITECTURE.md 4.9).

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

import { renderHtml } from '../../plugin/server/src/report/html.js';
import { createTools } from '../../plugin/server/src/tools/index.js';
import { AI_BOTS_VERIFIED } from '../../plugin/server/src/util/ai-bots.js';
import { googleLatestLinksCsv } from '../helpers/exports.js';
import { logLine } from '../helpers/logs.js';
import { makeRun } from '../helpers/run-factory.js';
import { makeDeps, toolNamed } from '../tools/fakes.js';
import { assertSafeHtml, parseHtml } from './safety.js';

const GPTBOT = 'Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)';

/** @param {string} out @param {string} id */
function section(out, id) {
  const start = out.indexOf(`<section id="${id}">`);
  assert.notEqual(start, -1, `no section ${id}`);
  return out.slice(start, out.indexOf('</section>', start));
}

const run = () => makeRun({
  run_id: 'r1',
  ai: { bots_verified: AI_BOTS_VERIFIED, policy: null, robots: 'ok', agents: [{ token: 'GPTBot', allowed: false }], training_preference: 'none', preference_lines: 0, llms_txt: null },
  fixes: /** @type {any} */ ({
    base_run_id: 'r0',
    results: [{ finding_id: 'a', check_id: 'seo.title.missing', title: 'Page has no title', severity: 'high', url: 'https://example.test/a', file: 'app/(marketing)/[slug]/page.tsx', outcome: 'closed', detail: 'Gone.', replaced_by: [] }],
    notes: [],
  }),
});

/** @type {string} */
let root;
/** @type {string} */
let out;
before(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'seekwide-imports-layout-'));
  const project = path.join(root, 'project');
  await mkdir(path.join(project, 'logs'), { recursive: true });
  await writeFile(path.join(project, 'latest.csv'), googleLatestLinksCsv());
  await writeFile(path.join(project, 'logs', 'access.log'), [logLine('/', 200, GPTBOT, '20/Nov/2026:10:00:00 +0000'), logLine('/a', 200, GPTBOT, '23/Nov/2026:10:00:00 +0000')].join('\n'));
  const fake = makeDeps({ projectDir: project, runs: [run()] });
  const tools = createTools(fake.deps);
  await toolNamed(tools, 'search_data_import').handler({ path: 'latest.csv', source: 'google_search_console_latest_links', project_dir: project });
  await toolNamed(tools, 'log_import').handler({ paths: ['logs/access.log'], project_dir: project });
  await toolNamed(tools, 'report_render').handler({ project_dir: project, formats: ['html'] });
  const [, options] = /** @type {any} */ (fake.calls.renderHtml[0]);
  out = renderHtml(run(), options);
});
after(() => rm(root, { recursive: true, force: true }));

describe('imported sections in the HTML report', () => {
  it('sets a long figure smaller and keeps each of its words on one line; a short one is unchanged', () => {
    const links = section(out, 'links-from-other-sites');
    assert.match(links, /<div class="fig"><b class="lg"><span class="w">2026-06-14<\/span> <span class="w">to<\/span> <span class="w">2026-11-15<\/span><\/b><span>Crawled by Google<\/span><\/div>/);
    assert.match(links, /<div class="fig"><b>4<\/b><span>Linking pages<\/span><\/div>/);
    assert.match(links, /<td><code class="p">other\.test<\/code><\/td>/, 'a linking site may break anywhere');
    const css = parseHtml(out).css;
    assert.match(css, /\.fig b\.lg\{font-size:16px;line-height:1\.3\}\n\.fig \.w\{white-space:nowrap\}\n\.fig b\+span\{display:block;/);
  });

  it('puts the note on the server logs above its panel, as every other imported section does, and keeps a day range from crushing', () => {
    const logs = section(out, 'server-logs');
    assert.match(logs, /^<section id="server-logs"><h2>AI crawlers in the server logs \(imported\)<\/h2><p class="note">From access logs[^<]*<\/p><div class="panel pad">\n<dl>/);
    assert.equal(logs.match(/<p class="note">/g)?.length, 1);
    assert.match(logs, /<td class="dt">2026-11-20 to 2026-11-23<\/td>/);
    assert.match(parseHtml(out).css, /\n\.dt\{min-width:7\.5em\}/);
  });

  it('lets a source file path break anywhere in a table cell, while other codes stay whole', () => {
    assert.match(section(out, 'fixes'), /<td><code class="p">app\/\(marketing\)\/\[slug\]\/page\.tsx<\/code><\/td>/);
    assert.match(section(out, 'fixes'), /\(<code>seo\.title\.missing<\/code>\)/);
  });

  it('spaces notes that follow a panel, and lets the search data of a top fix wrap', () => {
    const css = parseHtml(out).css;
    assert.match(css, /\.pad\+\.pad,\.pad\+\.warn,\.pad\+\.note,\.pad\+\.meta-p\{margin-top:12px\}/);
    assert.match(css, /\.more \.fn\{white-space:normal\}/);
    assertSafeHtml(out);
  });
});

it('keeps a long number at the full size: it has no words to wrap between', () => {
  const run = makeRun({ run_id: 'now' });
  const comparison = { base_run_id: 'before', run_id: 'now', resolved: [], added: [], persisting: 1234567890123, scores: {}, notes: [] };
  const changes = section(renderHtml(run, { comparison: /** @type {any} */ (comparison) }), 'changes');
  assert.match(changes, /<div class="fig"><b>1234567890123<\/b><span>Still present<\/span><\/div>/);
});

describe('the printed report', () => {
  /** @returns {string} The print style sheet. */
  const print = () => {
    const css = parseHtml(out).css;
    const start = css.indexOf('@media print{');
    return css.slice(start, css.indexOf('\n}', start));
  };

  // Measured with Playwright (Chrome 159, print media, 695 px = the A4 content width): no table of the sample, the
  // all-imports run or a 9-module progress report is wider than the page, so no browser shrinks the document.
  it('fits every table to the paper: body and header cells may break anywhere and numbers may wrap, so nothing is shrunk or cut off', () => {
    const p = print();
    assert.match(p, /\n\.tw\{overflow:visible\}\ntable\{font-size:8\.5pt\}\nth\{letter-spacing:\.03em;overflow-wrap:anywhere\}\nth\.n\{white-space:normal\}\ntd,td code\{overflow-wrap:anywhere\}\ntd code\{font-size:7\.5pt\}/);
    assert.ok(!/\.tw\{[^}]*break-inside/.test(p), 'a table taller than a page starts where it is, not on a page of its own');
    assert.match(p, /tr\{break-inside:avoid\}/);
    assert.match(p, /thead\{display:table-header-group\}/);
  });

  it('moves a section heading to the next page when little room is left below it, in Firefox too, which ignores break-after', () => {
    const p = print();
    assert.match(p, /\nh2,\.lede\{break-inside:avoid\}/);
    assert.match(p, /\nh2::after\{content:"";display:block;height:90pt;margin-bottom:-90pt\}/);
    assert.match(p, /h2,h3,h4,\.mod-h,\.band,\.lede\{break-after:avoid\}/);
    assert.ok(!p.includes('#scores{'), 'nine tiles do not fit on one page, so the scores may break between rows');
  });

  it('stacks a score tile\'s ring above its name, and lets the method break across pages', () => {
    const p = print();
    assert.match(p, /\n\.tile-h\{flex-direction:column;align-items:flex-start;gap:6px\}/);
    assert.match(p, /\n\.method\{display:block\}\n\.method svg\{display:none\}/);
    assert.ok(!/\.method\{break-inside:avoid\}|,\.method\{break-inside/.test(p));
  });

  it('says what a browser without ::details-content prints of an Info row', () => {
    assert.match(section(out, 'findings'), /<p class="pnote">Info rows are closed\. This browser prints only their summary lines; open a row before printing to include its evidence\.<\/p>/);
  });
});
