// audit_run and the keyword checks: the profile's searches and the stored Search Console import reach the checks
// (rule set 0.3.6); a missing import is normal and a damaged one is a note, never a failed audit.

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

import { allChecks } from '../../plugin/server/src/checks/registry.js';
import { importExport } from '../../plugin/server/src/imports/parse.js';
import { saveSearchImport } from '../../plugin/server/src/store/imports.js';
import { KEYWORDS_OTHER_SITE, KEYWORDS_PROFILE_UNREADABLE, SEARCH_IMPORT_UNREADABLE, keywordsFor } from '../../plugin/server/src/tools/audit-keywords.js';
import { createTools } from '../../plugin/server/src/tools/index.js';
import { googleZipEnglish } from '../helpers/exports.js';
import { makeCrawl, makePage } from '../helpers/factories.js';
import { jobFor, makeDeps, toolNamed } from './fakes.js';

const SITE = 'https://example.test';
const PROFILE = {
  schema_version: 1, site_url: SITE, brand: { name: 'Acme' }, updated_at: '2026-12-13T00:00:00.000Z',
  target_queries: ['espresso machine'],
  page_targets: [{ url: `${SITE}/pricing`, query: 'pricing plans' }],
};

/** @type {string} */
let root;
before(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'seekwide-keywords-'));
});
after(() => rm(root, { recursive: true, force: true }));

/** A project folder with a Search Console import whose queries are `queries`, or none. @param {string} name @param {{query: string, clicks: number, impressions: number, position: number|null}[]|null} queries */
async function project(name, queries) {
  const dir = path.join(root, name);
  await mkdir(dir);
  if (queries !== null) {
    const record = await importExport({ bytes: googleZipEnglish(), path: 'gsc.zip', source: 'google_search_console', importedAt: '2026-12-13T00:00:00.000Z' });
    await saveSearchImport(dir, { ...record, queries });
  }
  return dir;
}

/** @param {Parameters<typeof makeDeps>[0]} [seed] */
function setup(seed = {}) {
  const crawl = makeCrawl({
    id: 'c-1',
    pages: [
      makePage({ url: `${SITE}/`, titles: ['Acme coffee'], text_excerpt: 'See our pricing plans for teams.' }),
      makePage({ url: `${SITE}/pricing`, titles: ['Prices'], headings: [{ level: 1, text: 'Pricing plans', line: 4 }] }),
    ],
  });
  const fake = makeDeps({ jobs: [jobFor(crawl)], results: [crawl], profile: PROFILE, ...seed });
  fake.deps.checks = allChecks();
  /** @param {string} dir @param {object} [args] */
  const run = (dir, args = {}) => toolNamed(createTools(fake.deps), 'audit_run').handler({ job_id: 'c-1', project_dir: dir, modules: ['seo'], check_core_web_vitals: false, ...args });
  return { fake, run };
}

/** @param {any} result @param {string} id */
const stat = (result, id) => /** @type {any[]} */ (result).find((check) => check.id === id);

describe('audit_run with the keyword checks', () => {
  it('passes the profile\'s page targets, target queries and brand, and the import\'s queries, to the checks', async () => {
    const dir = await project('with-import', [
      { query: 'acme coffee', clicks: 40, impressions: 900, position: 1 },
      { query: 'decaf beans', clicks: 3, impressions: 300, position: 11 },
    ]);
    const { fake, run } = setup();
    const result = await run(dir);
    const saved = fake.runs[0];
    for (const id of ['seo.keywords.target_not_in_title', 'seo.keywords.target_not_in_h1', 'seo.keywords.search_without_page', 'seo.keywords.unlinked_mention']) {
      assert.equal(stat(saved.checks, id)?.status, 'run', id);
    }
    assert.deepEqual(saved.findings.filter((f) => f.check_id === 'seo.keywords.target_not_in_title').map((f) => f.url), [`${SITE}/pricing`]);
    assert.deepEqual(saved.findings.filter((f) => f.check_id === 'seo.keywords.unlinked_mention').map((f) => f.url), [`${SITE}/`]);
    const searches = /** @type {any} */ (saved.findings.find((f) => f.check_id === 'seo.keywords.search_without_page')?.evidence.observed).searches;
    assert.deepEqual(searches.map((/** @type {any} */ s) => [s.query, s.source]), [['decaf beans', 'search_console'], ['espresso machine', 'profile']], 'the brand search is left out');
    assert.equal(saved.modules.seo.score, result.modules.seo.score);
    assert.ok(saved.findings.filter((f) => f.check_id.startsWith('seo.keywords.')).every((f) => f.weight === 0 && f.severity === 'info'));
    assert.ok(!result.notes.some((/** @type {string} */ note) => note.includes('seo.keywords')), 'no note when all was read');
  });

  it('runs the search check on target queries alone when there is no import, and the import alone with no profile', async () => {
    const empty = await project('no-import', null);
    const { fake, run } = setup();
    await run(empty);
    assert.equal(stat(fake.runs[0].checks, 'seo.keywords.search_without_page')?.status, 'run');

    const imported = await project('import-only', [{ query: 'decaf beans', clicks: 3, impressions: 300, position: 11 }]);
    const alone = setup({ profile: null });
    const result = await alone.run(imported);
    const checks = alone.fake.runs[0].checks;
    assert.equal(stat(checks, 'seo.keywords.search_without_page')?.status, 'run');
    assert.equal(stat(checks, 'seo.keywords.target_not_in_title')?.status, 'skipped');
    assert.match(stat(result.skipped_checks, 'seo.keywords.target_not_in_title')?.reason ?? '', /set page_targets in the profile/);
  });

  it('reads an import of schema version 1, which has no queries, as an import without searches', async () => {
    const dir = await project('v1', []);
    const file = path.join(dir, '.seekwide', 'imports', 'google_search_console.json');
    const record = await importExport({ bytes: googleZipEnglish(), path: 'gsc.zip', source: 'google_search_console', importedAt: '2026-12-13T00:00:00.000Z' });
    const { queries, ...older } = record;
    assert.ok(queries.length > 0);
    await writeFile(file, JSON.stringify({ ...older, schema_version: 1 }));
    const { fake, run } = setup({ profile: null });
    const result = await run(dir);
    assert.equal(stat(fake.runs[0].checks, 'seo.keywords.search_without_page')?.status, 'skipped');
    assert.ok(!result.notes.some((/** @type {string} */ note) => note.startsWith(SEARCH_IMPORT_UNREADABLE)), 'an old import is not damaged');
  });

  it('a damaged import or an unreadable profile is a note, never a failed audit', async () => {
    const dir = await project('broken', []);
    await writeFile(path.join(dir, '.seekwide', 'imports', 'google_search_console.json'), '{not json');
    const { fake, run } = setup({ profile: null });
    const result = await run(dir);
    const note = result.notes.find((/** @type {string} */ text) => text.startsWith(SEARCH_IMPORT_UNREADABLE));
    assert.match(note ?? '', /google_search_console\.json is damaged or was not written by Seekwide: it is not JSON/);
    assert.equal(stat(result.skipped_checks, 'seo.keywords.search_without_page')?.reason, note);
    assert.equal(fake.runs.length, 1, 'the run is saved');

    const unreadable = setup();
    unreadable.fake.deps.readProfile = async () => { throw new Error('damaged'); };
    const second = await unreadable.run(await project('unreadable', null));
    assert.ok(second.notes.includes(KEYWORDS_PROFILE_UNREADABLE));
    assert.equal(stat(second.skipped_checks, 'seo.keywords.target_not_in_title')?.reason, KEYWORDS_PROFILE_UNREADABLE);
  });

  it('reads nothing when the seo module does not run', async () => {
    const { fake, run } = setup();
    fake.deps.loadSearchImport = async () => { throw new Error('must not be read'); };
    const result = await run(await project('links-only', null), { modules: ['links'], check_outbound_links: false });
    assert.ok(!result.notes.some((/** @type {string} */ note) => note.includes('seo.keywords')));
  });
});

describe('keywordsFor', () => {
  it('uses the profile only for its own site, and reads a deployed address of a local crawl on the local server', () => {
    const crawl = makeCrawl();
    const own = keywordsFor(/** @type {any} */ ({ ...PROFILE, brand: { name: 'Acme', alternate_names: ['Acme Co'] } }), crawl);
    assert.deepEqual(own, { pageTargets: PROFILE.page_targets, targetQueries: ['espresso machine'], brands: ['Acme', 'Acme Co'], note: null });
    assert.deepEqual(keywordsFor(/** @type {any} */ ({ ...PROFILE, site_url: 'https://other.test' }), crawl), { pageTargets: [], targetQueries: [], brands: [], note: KEYWORDS_OTHER_SITE });
    assert.equal(keywordsFor(/** @type {any} */ ({ ...PROFILE, site_url: 'https://other.test', page_targets: [], target_queries: [] }), crawl).note, null);
    assert.deepEqual(keywordsFor(null, crawl), { pageTargets: [], targetQueries: [], brands: [], note: null });
    const local = makeCrawl({ site_origin: 'http://localhost:3000', site_host: 'localhost:3000', start_url: 'http://localhost:3000/', options: { max_pages: 25, rate_per_sec: 1, include_subdomains: false, local: true, deployed_origin: SITE } });
    assert.deepEqual(keywordsFor(/** @type {any} */ (PROFILE), local).pageTargets, [{ url: 'http://localhost:3000/pricing', query: 'pricing plans' }]);
  });
});
