import path from 'node:path';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ToolError } from '../../plugin/server/src/mcp/stdio.js';
import { LIMITS } from '../../plugin/server/src/config.js';
import { createTools } from '../../plugin/server/src/tools/index.js';
import { UNTRUSTED_NOTE } from '../../plugin/server/src/tools/common.js';
import { PROJECT, makeDeps, toolNamed } from './fakes.js';
import { SITE, makeCrawl, makePage, makeRedirect } from '../helpers/factories.js';

/** @import { Finding, Run } from '../../plugin/server/src/types.js' */

/**
 * @param {string} id
 * @param {Partial<Finding>} [overrides]
 * @returns {Finding}
 */
function makeFinding(id, overrides = {}) {
  return {
    id, check_id: 'seo.title.missing', module: 'seo', engine: 'code', title: 'Title is missing', severity: 'high',
    weight: 4, impact: 3, effort: 1, confidence: 'confirmed', status: 'fail', url: `https://example.test/${id}`,
    selector: null, line: null, evidence: { observed: 'page text' }, related_urls: [], recommendation: 'Add a title.',
    fix: null, doc_ref: 'https://developers.google.com/search', detected_at: '2026-11-11T14:03:22.000Z', ...overrides,
  };
}

/**
 * @param {string} runId
 * @param {Finding[]} findings
 * @returns {Run}
 */
function makeRun(runId, findings) {
  return /** @type {Run} */ ({
    schema_version: 1, rules_version: '0.1.0', plugin_version: '0.1.0', run_id: runId, created_at: '2026-11-11T14:03:22.000Z',
    start_url: 'https://example.test/', site_origin: 'https://example.test', crawl: /** @type {any} */ ({}),
    modules_requested: ['seo'], modules: {}, checks: [], findings,
  });
}

const FINDINGS = [
  makeFinding('a'),
  makeFinding('b', { severity: 'medium', check_id: 'seo.h1.missing', url: 'https://example.test/Blog/post' }),
  makeFinding('c', { module: 'links', check_id: 'links.internal.broken', severity: 'medium' }),
  makeFinding('d', { url: null }),
];

/** @param {ReturnType<typeof makeDeps>} fake @param {string} name */
const tool = (fake, name) => toolNamed(createTools(fake.deps), name);

describe('findings_query', () => {
  it('orders by priority, or keeps only the quick wins, without changing what a finding says', async () => {
    const findings = [
      makeFinding('low', { severity: 'low', impact: 2, effort: 1 }),
      makeFinding('hard', { severity: 'high', impact: 3, effort: 3 }),
      makeFinding('easy', { severity: 'high', impact: 3, effort: 1, url: 'https://example.test/b' }),
      makeFinding('easy2', { severity: 'high', impact: 3, effort: 1, url: 'https://example.test/a' }),
      makeFinding('small', { severity: 'medium', impact: 1, effort: 1 }),
      makeFinding('info', { severity: 'info', impact: 2, effort: 1, weight: 0 }),
      makeFinding('crit', { severity: 'critical', impact: 2, effort: 2 }),
    ];
    const fake = makeDeps({ runs: [makeRun('r1', findings)] });
    const ids = async (/** @type {object} */ args) => (await tool(fake, 'findings_query').handler(args)).findings.map((/** @type {Finding} */ f) => f.id);
    assert.deepEqual(await ids({}), findings.map((f) => f.id));
    assert.deepEqual(await ids({ order: 'stored' }), findings.map((f) => f.id));
    assert.deepEqual(await ids({ order: 'priority' }), ['crit', 'easy2', 'easy', 'hard', 'small', 'low', 'info']);
    assert.deepEqual(await ids({ order: 'quick_wins' }), ['easy2', 'easy', 'low']);
    assert.deepEqual(await ids({ order: 'quick_wins', severity: 'low' }), ['low']);
    assert.equal((await tool(fake, 'findings_query').handler({ order: 'quick_wins' })).total, 3);
  });

  it('returns the last run with defaults and the untrusted-text note', async () => {
    const fake = makeDeps({ runs: [makeRun('r1', []), makeRun('r2', FINDINGS)] });
    const result = await tool(fake, 'findings_query').handler({});
    assert.deepEqual(fake.calls.loadRun, [[PROJECT, 'last']]);
    assert.equal(result.run_id, 'r2');
    assert.equal(result.total, 4);
    assert.equal(result.returned, 4);
    assert.equal(result.next_offset, null);
    assert.equal(result._note, UNTRUSTED_NOTE);
  });

  it('filters by module, severity, check id and URL text', async () => {
    const fake = makeDeps({ runs: [makeRun('r2', FINDINGS)] });
    const query = tool(fake, 'findings_query').handler;
    assert.deepEqual((await query({ module: 'links' })).findings.map((/** @type {Finding} */ f) => f.id), ['c']);
    assert.deepEqual((await query({ severity: 'medium' })).findings.map((/** @type {Finding} */ f) => f.id), ['b', 'c']);
    assert.deepEqual((await query({ check_id: 'seo.title.missing' })).findings.map((/** @type {Finding} */ f) => f.id), ['a', 'd']);
    assert.deepEqual((await query({ url_contains: 'blog/' })).findings.map((/** @type {Finding} */ f) => f.id), ['b']);
  });

  it('pages with limit and offset', async () => {
    const many = Array.from({ length: 120 }, (_, i) => makeFinding(`f${i}`));
    const fake = makeDeps({ runs: [makeRun('r', many)] });
    const query = tool(fake, 'findings_query').handler;
    const first = await query({});
    assert.equal(first.returned, 50);
    assert.equal(first.next_offset, 50);
    const last = await query({ limit: 30, offset: 100 });
    assert.equal(last.returned, 20);
    assert.equal(last.findings[0].id, 'f100');
    assert.equal(last.next_offset, null);
  });

  it('clips long evidence strings and lists in the result, not in the stored run', async () => {
    const big = makeFinding('big', {
      evidence: { observed: 'x'.repeat(5_000_000), expected: Array.from({ length: 300 }, (_, i) => `title ${i}`), detail: { nested: ['y'.repeat(1000)] } },
    });
    const fake = makeDeps({ runs: [makeRun('r', [big])] });
    const result = await tool(fake, 'findings_query').handler({});
    const evidence = result.findings[0].evidence;
    assert.equal(evidence.observed.length, LIMITS.maxObservedLength, 'an observed text, a list written out, gets more room');
    assert.equal(evidence.expected.length, 10);
    assert.equal(evidence.detail.nested[0].length, LIMITS.maxStringLength);
    assert.ok(JSON.stringify(result).length < 10_000);
    assert.equal(fake.runs[0].findings[0].evidence.observed.length, 5_000_000);
  });

  it('names the run\'s rule set, and with a check id whether that check ran and why not', async () => {
    const run = { ...makeRun('r', FINDINGS), checks: [{ id: 'seo.keywords.search_without_page', module: 'seo', status: 'skipped', skip_reason: 'Needs the searches people made.', applicable: 0, passed: 0, failed: 0 }] };
    const fake = makeDeps({ runs: [/** @type {Run} */ (run)] });
    const skipped = await tool(fake, 'findings_query').handler({ check_id: 'seo.keywords.search_without_page' });
    assert.equal(skipped.rules_version, '0.1.0');
    assert.deepEqual(skipped.check, { status: 'skipped', skip_reason: 'Needs the searches people made.', applicable: 0 });
    assert.equal((await tool(fake, 'findings_query').handler({ check_id: 'seo.keywords.researched_without_page' })).check, null, 'a check the run did not know');
    assert.equal('check' in (await tool(fake, 'findings_query').handler({})), false);
  });

  it('explains a missing run and rejects malformed run ids', async () => {
    const fake = makeDeps();
    await assert.rejects(tool(fake, 'findings_query').handler({ run_id: 'r9' }), (error) =>
      error instanceof ToolError && error.message === 'Run r9 was not found. Call runs_list to see the saved runs, or audit_run to create one.');
    await assert.rejects(tool(fake, 'findings_query').handler({ run_id: '../../etc' }), (error) => error instanceof ToolError && /Invalid run id/.test(error.message));
  });
});

describe('runs_list', () => {
  it('lists runs newest first and clips to 50', async () => {
    const runs = Array.from({ length: 55 }, (_, i) => makeRun(`r${String(i).padStart(2, '0')}`, []));
    const fake = makeDeps({ runs });
    const dir = path.resolve('/x');
    const result = await tool(fake, 'runs_list').handler({ project_dir: dir });
    assert.equal(result.project_dir, dir);
    assert.equal(result.total, 55);
    assert.equal(result.runs.length, 50);
    assert.equal(result.runs[0].run_id, 'r54');
    assert.equal(result.runs[49].run_id, 'r05');
  });

  it('returns an empty list for a project without runs', async () => {
    const result = await tool(makeDeps(), 'runs_list').handler({});
    assert.deepEqual(result, { project_dir: PROJECT, total: 0, runs: [], _note: UNTRUSTED_NOTE });
  });
});

describe('runs_compare', () => {
  it('compares last with previous by default and clips the lists', async () => {
    const base = makeRun('r1', [makeFinding('old1'), makeFinding('old2'), makeFinding('same')]);
    const current = makeRun('r2', [makeFinding('same'), makeFinding('new1')]);
    const fake = makeDeps({ runs: [base, current] });
    const result = await tool(fake, 'runs_compare').handler({ limit: 1 });
    assert.equal(result.base_run_id, 'r1');
    assert.equal(result.run_id, 'r2');
    assert.equal(result.resolved_total, 2);
    assert.equal(result.added_total, 1);
    assert.equal(result.persisting, 1);
    assert.equal(result.resolved.length, 1);
    assert.deepEqual(result.added, [{ id: 'new1', check_id: 'seo.title.missing', severity: 'high', title: 'Title is missing', url: 'https://example.test/new1', selector: null }]);
    assert.equal(result._note, UNTRUSTED_NOTE);
  });

  it('pages: true compares the pages of the two stored crawls by path, and says when a crawl is no longer stored', async () => {
    const baseCrawl = makeCrawl({ id: 'c-old', pages: [makePage({ url: `${SITE}/` }), makePage({ url: `${SITE}/a` }), makePage({ url: `${SITE}/b` }), makePage({ url: `${SITE}/c` })] });
    const currentCrawl = makeCrawl({ id: 'c-new', pages: [makePage({ url: `${SITE}/` }), makeRedirect(`${SITE}/a`, `${SITE}/new-a`), makePage({ url: `${SITE}/new-a` })] });
    const withCrawl = (/** @type {Run} */ run, /** @type {string} */ id) => /** @type {Run} */ ({ ...run, crawl: /** @type {any} */ ({ id }) });
    const fake = makeDeps({ runs: [withCrawl(makeRun('r1', []), 'c-old'), withCrawl(makeRun('r2', []), 'c-new')], results: [baseCrawl, currentCrawl] });
    const result = await tool(fake, 'runs_compare').handler({ pages: true, limit: 1 });
    assert.deepEqual(result.pages, {
      compared: true, base_pages: 4, current_pages: 2, kept: 1,
      redirected_total: 1, failing_total: 0, not_reached_total: 2, added_total: 1,
      redirected: [{ path: '/a', to: `${SITE}/new-a` }], failing: [], not_reached: ['/b'], added: ['/new-a'],
      notes: [result.pages.notes[0]],
    });
    assert.match(result.pages.notes[0], /A page not reached was not requested/);
    assert.equal((await tool(fake, 'runs_compare').handler({})).pages, undefined);

    const forgotten = makeDeps({ runs: [withCrawl(makeRun('r1', []), 'c-old'), withCrawl(makeRun('r2', []), 'c-new')], results: [currentCrawl] });
    const missing = await tool(forgotten, 'runs_compare').handler({ pages: true });
    assert.equal(missing.pages.compared, false);
    assert.match(missing.pages.reason, /^The crawl behind run r1 is no longer stored \(the 20 newest crawls are kept\)/);
  });

  it('defaults the limit to 20', async () => {
    const fake = makeDeps({ runs: [makeRun('r1', Array.from({ length: 30 }, (_, i) => makeFinding(`x${i}`))), makeRun('r2', [])] });
    const result = await tool(fake, 'runs_compare').handler({});
    assert.equal(result.resolved.length, 20);
    assert.equal(result.resolved_total, 30);
  });

  it('"previous" means the newest run older than the run being compared', async () => {
    const runs = ['r1', 'r2', 'r3'].map((id) => makeRun(id, [makeFinding(id)]));
    const fake = makeDeps({ runs });
    const middle = await tool(fake, 'runs_compare').handler({ run_id: 'r2' });
    assert.equal(middle.base_run_id, 'r1');
    assert.equal(middle.run_id, 'r2');
    const newest = await tool(fake, 'runs_compare').handler({ run_id: 'r3', base_run_id: 'previous' });
    assert.equal(newest.base_run_id, 'r2');
    await assert.rejects(tool(fake, 'runs_compare').handler({ run_id: 'r1' }), (error) =>
      error instanceof ToolError && error.message === 'No saved run is older than r1, so there is no previous run to compare it with. Pass base_run_id with another run id from runs_list.');
    const explicit = await tool(fake, 'runs_compare').handler({ run_id: 'r1', base_run_id: 'r3' });
    assert.equal(explicit.base_run_id, 'r3');
  });

  it('explains when there is no previous run or both refs name the same run', async () => {
    const one = makeDeps({ runs: [makeRun('r1', [])] });
    await assert.rejects(tool(one, 'runs_compare').handler({}), /No saved run is older than r1/);
    const two = makeDeps({ runs: [makeRun('r1', []), makeRun('r2', [])] });
    await assert.rejects(tool(two, 'runs_compare').handler({ run_id: 'r1', base_run_id: 'r1' }), /both name run r1/);
  });
});
