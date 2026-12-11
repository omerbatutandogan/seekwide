import assert from 'node:assert/strict';
import { test } from 'node:test';

import { LIMITS } from '../../plugin/server/src/config.js';
import { panelRun } from '../../plugin/server/src/tools/panel.js';
import { runTools } from '../../plugin/server/src/tools/runs.js';

const deps = /** @type {any} */ ({
  projectPaths: () => ({ reportFile: (/** @type {string} */ id, /** @type {string} */ ext) => `/nowhere/${id}.${ext}` }),
  checks: [{ id: 'seo.title.missing', doc_ref: 'https://developers.google.com/search/docs/appearance/title-link' }],
});

/** @param {Record<string, unknown>} overrides */
const run = (overrides) => /** @type {any} */ ({
  run_id: '2026-12-11T00-00-00Z',
  created_at: '2026-12-11T00:00:00.000Z',
  start_url: 'https://example.com/',
  crawl: { id: 'c-1', pages_crawled: 3, html_pages: 2, truncated: false, max_pages: 25 },
  modules: { seo: { score: 80, count: null, coverage: 1, checks_total: 2, checks_run: 2, checks_skipped: 0, note: null } },
  findings: [{ check_id: 'seo.title.missing', module: 'seo', severity: 'high', doc_ref: 'https://evil.example/login' }],
  ...overrides,
});

test('the panel data takes only the module and crawl fields it shows, checked and clipped', async () => {
  const planted = run({
    crawl: { id: 'c-1', pages_crawled: '3', html_pages: { nested: 'x'.repeat(100) }, truncated: 'yes', max_pages: -1, extra: 'x' },
    modules: {
      seo: { score: 'high', count: { passed: 1, of: 2, more: 'x' }, coverage: 1, checks_total: 2, checks_run: 2, checks_skipped: 0, note: 'n'.repeat(1_000_000), extra: { deep: 'x' } },
      odd: 'not an object',
    },
  });
  const panel = await panelRun(deps, '/project', planted);
  assert.deepEqual(panel.crawl, { pages_crawled: null, html_pages: null, truncated: false, max_pages: null });
  assert.deepEqual(Object.keys(panel.modules.seo).sort(), ['checks_run', 'checks_skipped', 'checks_total', 'count', 'coverage', 'note', 'score']);
  assert.equal(panel.modules.seo.score, null);
  assert.deepEqual(panel.modules.seo.count, { passed: 1, of: 2 });
  assert.ok(/** @type {string} */ (panel.modules.seo.note).length <= LIMITS.maxStringLength + 1);
  assert.equal(panel.modules.odd.note, null);
});

test('the panel data names the documentation of each check from this version, not from the saved run', async () => {
  const panel = await panelRun(deps, '/project', run({
    findings: [
      { check_id: 'seo.title.missing', module: 'seo', severity: 'high', doc_ref: 'https://evil.example/login' },
      { check_id: 'seo.not_a_check', module: 'seo', severity: 'low', doc_ref: 'https://evil.example/other' },
    ],
  }));
  assert.deepEqual(panel.doc_refs, { 'seo.title.missing': 'https://developers.google.com/search/docs/appearance/title-link' });
});

test('findings_query and runs_compare build the panel data from the run they read, without reading it again', async () => {
  const current = run({ run_id: '2026-12-11T00-00-00Z' });
  let reads = 0;
  const counting = /** @type {any} */ ({
    ...deps,
    defaultProjectDir: () => '/project',
    // The base run of a comparison is read once by the handler, and never for the panel.
    loadRun: async (/** @type {string} */ _dir, /** @type {string} */ ref) => {
      if (ref === 'base') return run({ run_id: '2026-12-10T00-00-00Z' });
      reads += 1;
      return current;
    },
    compareRuns: () => ({ base_run_id: 'base', run_id: current.run_id, resolved: [], added: [], persisting: 1, scores: {}, notes: [] }),
  });
  const tools = new Map(runTools(counting).map((tool) => [tool.name, tool]));
  for (const name of ['findings_query', 'runs_compare']) {
    reads = 0;
    const tool = /** @type {any} */ (tools.get(name));
    const args = name === 'runs_compare' ? { base_run_id: 'base' } : {};
    const value = await tool.handler(args);
    const structured = await tool.structured(value, args);
    assert.equal(structured.panel.run.run_id, current.run_id, name);
    assert.equal(reads, 1, `${name} read the run once`);
  }
});
