// audit_run and the keyword checks: the profile's searches, the stored Search Console import and its exports filtered
// to single pages reach the checks (rule set 0.3.6); a missing import is normal and a damaged one is a note, never a
// failed audit.

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

import { allChecks } from '../../plugin/server/src/checks/registry.js';
import { importExport } from '../../plugin/server/src/imports/parse.js';
import { saveSearchImport } from '../../plugin/server/src/store/imports.js';
import {
  KEYWORDS_OLD_CRAWL, KEYWORDS_OTHER_SITE, KEYWORDS_PROFILE_UNREADABLE, KEYWORD_IMPORT_UNREADABLE, PAGE_IMPORTS_UNREADABLE, SEARCH_IMPORT_NO_QUERIES, SEARCH_IMPORT_OTHER_SITE, SEARCH_IMPORT_UNREADABLE,
  auditUrl, keywordsFor, pageQueriesFor, targetsDroppedNote, targetsNotCrawledNote, withImportedTargets,
} from '../../plugin/server/src/tools/audit-keywords.js';
import { createTools } from '../../plugin/server/src/tools/index.js';
import { KEYWORD_ROWS, bingKeywordResearchDownload, googleZipEnglish } from '../helpers/exports.js';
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

/**
 * A page export as `loadPageImports` gives it, with only what the keyword checks read.
 * @param {string} url @param {[string, number, number|null][]} rows
 * @returns {any}
 */
const exported = (url, rows) => ({ url, queries: rows.map(([query, impressions, position]) => ({ query, clicks: 1, impressions, position })) });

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
    const searches = saved.findings.find((f) => f.check_id === 'seo.keywords.search_without_page')?.evidence.observed;
    assert.equal(searches, '“espresso machine” (a target search in the profile); “decaf beans” (300 impressions, average position 11.0)', 'the profile\'s first; the brand search is left out');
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
    assert.ok(result.notes.includes(SEARCH_IMPORT_NO_QUERIES), 'the note says the import has no searches and how to get them');
    assert.equal(stat(result.skipped_checks, 'seo.keywords.search_without_page')?.reason, SEARCH_IMPORT_NO_QUERIES);
    const query = /** @type {any} */ (await toolNamed(createTools(fake.deps), 'findings_query').handler({ project_dir: dir, check_id: 'seo.keywords.search_without_page' }));
    assert.deepEqual(query.check, { status: 'skipped', skip_reason: SEARCH_IMPORT_NO_QUERIES, applicable: 0 }, 'findings_query says why the list is empty');
    assert.equal(typeof query.rules_version, 'string');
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

  it('notes a crawl made before rule set 0.3.7, whose pages have no body_text, when there are page targets', async () => {
    const dir = await project('old-crawl', null);
    const pages = [
      makePage({ url: `${SITE}/`, titles: ['Acme coffee'], text_excerpt: 'See our pricing plans for teams.' }),
      makePage({ url: `${SITE}/pricing`, titles: ['Prices'], headings: [{ level: 1, text: 'Pricing plans', line: 4 }] }),
    ];
    for (const page of pages) delete page.body_text;
    const crawl = makeCrawl({ id: 'c-1', pages });
    const fake = makeDeps({ jobs: [jobFor(crawl)], results: [crawl], profile: PROFILE });
    fake.deps.checks = allChecks();
    const result = await toolNamed(createTools(fake.deps), 'audit_run').handler({ job_id: 'c-1', project_dir: dir, modules: ['seo'], check_core_web_vitals: false });
    assert.ok(result.notes.includes(KEYWORDS_OLD_CRAWL));
    const mention = fake.runs[0].findings.find((f) => f.check_id === 'seo.keywords.unlinked_mention');
    assert.equal(/** @type {any} */ (mention?.evidence.observed).excerpt_only, true);
    const fresh = setup();
    const again = await fresh.run(await project('new-crawl', null));
    assert.ok(!again.notes.includes(KEYWORDS_OLD_CRAWL));
  });

  it('reads nothing when the seo module does not run', async () => {
    const { fake, run } = setup();
    fake.deps.loadSearchImport = async () => { throw new Error('must not be read'); };
    const result = await run(await project('links-only', null), { modules: ['links'], check_outbound_links: false });
    assert.ok(!result.notes.some((/** @type {string} */ note) => note.includes('seo.keywords')));
  });
});

describe('audit_run with Search Console exports filtered to single pages', () => {
  it('makes the top query of a page\'s export, not a brand search and with a significant word, a target of that page', async () => {
    const { fake, run } = setup({ profile: { ...PROFILE, page_targets: [] } });
    fake.deps.loadPageImports = async () => [
      exported(`${SITE}/pricing`, [['acme pricing', 900, 1.2], ['xy', 800, 3], ['team plans', 80, 6.5], ['pricing', 40, 9]]),
    ];
    const result = await run(await project('page-target', null));
    const saved = fake.runs[0];
    assert.equal(stat(saved.checks, 'seo.keywords.target_not_in_title')?.status, 'run');
    const finding = saved.findings.find((f) => f.check_id === 'seo.keywords.target_not_in_title');
    assert.deepEqual(finding?.evidence.observed, { query: 'team plans', source: 'search_console', impressions: 80, position: 6.5, title: 'Prices' }, 'the brand search and a search without a significant word are passed over');
    assert.equal(stat(saved.checks, 'seo.keywords.shared_query')?.status, 'skipped', 'one page export is not enough to compare');
    assert.match(stat(result.skipped_checks, 'seo.keywords.shared_query')?.reason ?? '', /two or more pages/);
  });

  it('runs shared_query when two pages of the site have exports, and leaves out a page of another site', async () => {
    const { fake, run } = setup();
    fake.deps.loadPageImports = async () => [
      exported('https://other.test/pricing', [['pricing plans', 500, 2]]),
      exported(`${SITE}/`, [['pricing plans', 30, 8]]),
      exported(`${SITE}/pricing`, [['pricing plans', 400, 2]]),
    ];
    await run(await project('shared', null));
    const findings = fake.runs[0].findings.filter((f) => f.check_id === 'seo.keywords.shared_query');
    assert.deepEqual(findings.map((f) => f.url).sort(), [`${SITE}/`, `${SITE}/pricing`]);
    const home = findings.find((f) => f.url === `${SITE}/`)?.evidence.observed;
    assert.equal(home, `“pricing plans”: this page 30 impressions (position 8.0); also ${SITE}/pricing 400 impressions (position 2.0)`);
    // The profile's target and the export's top query are one search: the profile's is kept, once.
    const mention = fake.runs[0].findings.find((f) => f.check_id === 'seo.keywords.unlinked_mention');
    assert.equal(/** @type {any} */ (mention?.evidence.observed).source, 'profile');
  });

  it('a damaged store of page exports is a note, never a failed audit', async () => {
    const dir = await project('broken-pages', []);
    await writeFile(path.join(dir, '.seekwide', 'imports', 'google_search_console_pages.json'), '{not json');
    const { fake, run } = setup({ profile: null });
    const result = await run(dir);
    const note = result.notes.find((/** @type {string} */ text) => text.startsWith(PAGE_IMPORTS_UNREADABLE));
    assert.match(note ?? '', /google_search_console_pages\.json is damaged or was not written by Seekwide: it is not JSON/);
    assert.equal(stat(result.skipped_checks, 'seo.keywords.shared_query')?.reason, note);
    assert.equal(stat(result.skipped_checks, 'seo.keywords.target_not_in_title')?.reason, note);
    assert.equal(fake.runs.length, 1, 'the run is saved');
  });
});

describe('pageQueriesFor and withImportedTargets', () => {
  it('keep the exports of the audited site, read on the local server for a local crawl', () => {
    const entries = [exported('https://other.test/a', [['x', 1, 1]]), exported(`${SITE}/pricing`, [['pricing plans', 10, 1]]), exported('https://www.example.test/b', [['b', 1, 1]])];
    assert.deepEqual(pageQueriesFor(entries, makeCrawl()).map((entry) => entry.url), [`${SITE}/pricing`, `${SITE}/b`], 'the www. address is read on the crawled origin');
    const local = makeCrawl({ site_origin: 'http://localhost:3000', site_host: 'localhost:3000', start_url: 'http://localhost:3000/', options: { max_pages: 25, rate_per_sec: 1, include_subdomains: false, local: true, deployed_origin: SITE } });
    assert.deepEqual(pageQueriesFor(entries, local).map((entry) => entry.url), ['http://localhost:3000/pricing', 'http://localhost:3000/b']);
  });

  it('put the profile\'s targets first and add an export\'s top query only when it is another search and the page has fewer than two', () => {
    const profile = [{ url: `${SITE}/a`, query: 'Cold brew', source: /** @type {const} */ ('profile') }];
    const same = withImportedTargets(profile, [exported(`${SITE}/a`, [['cold  BREW', 50, 3]])], []);
    assert.deepEqual(same, { targets: profile, dropped: 0 }, 'the same search, folded, is the profile\'s');
    const other = withImportedTargets(profile, [exported(`${SITE}/a`, [['iced coffee', 50, 3], ['acme', 90, 1]])], ['Acme']);
    assert.deepEqual(other.targets, [...profile, { url: `${SITE}/a`, query: 'iced coffee', source: 'search_console', impressions: 50, position: 3 }]);
    const full = [...profile, { url: `${SITE}/a`, query: 'espresso', source: /** @type {const} */ ('profile') }];
    assert.deepEqual(withImportedTargets(full, [exported(`${SITE}/a`, [['iced coffee', 50, 3]])], []), { targets: full, dropped: 0 }, 'two targets a page at most');
    assert.deepEqual(withImportedTargets([], [exported(`${SITE}/b`, [['acme', 90, 1], ['of to', 20, 2]])], ['Acme']).targets, [], 'nothing left to choose');
  });

  it('keep at most two of the profile\'s own targets a page, the first ones, and count the pages cut', () => {
    const own = (/** @type {string} */ path, /** @type {string} */ query) => ({ url: `${SITE}${path}`, query, source: /** @type {const} */ ('profile') });
    const many = [own('/a', 'one'), own('/a', 'two'), own('/a', 'three'), own('/b', 'four'), own('/a', 'five')];
    const { targets, dropped } = withImportedTargets(many, [], []);
    assert.deepEqual(targets.map((target) => target.query), ['one', 'two', 'four']);
    assert.equal(dropped, 1);
    assert.match(targetsDroppedNote(1), /more than 2 searches for 1 page in page_targets; .* used the first 2 of each/);
  });
});

describe('audit_run notes about the profile\'s page targets and the imports', () => {
  it('reads a page target on the www. or http address of the audited site on the crawled page, and notes one that matches no crawled page', async () => {
    const profile = { ...PROFILE, page_targets: [{ url: 'http://www.example.test/pricing', query: 'pricing plans' }, { url: `${SITE}/gone`, query: 'old plans' }, { url: `${SITE}/pricing`, query: 'team plans' }, { url: `${SITE}/pricing`, query: 'prices' }] };
    const { fake, run } = setup({ profile });
    const result = await run(await project('www-target', null));
    const title = fake.runs[0].findings.filter((f) => f.check_id === 'seo.keywords.target_not_in_title');
    assert.deepEqual(title.map((f) => /** @type {any} */ (f.evidence.observed).query), ['pricing plans', 'team plans'], 'the www. and http target is the crawled page\'s; a third search for it is dropped');
    assert.ok(result.notes.includes(targetsNotCrawledNote(1)), 'the target of a page not crawled is a note');
    assert.ok(result.notes.includes(targetsDroppedNote(1)));
    assert.ok(!result.notes.join(' ').includes('/gone'), 'the note names no address');
    assert.equal(auditUrl('https://WWW.example.test/a?b=1', makeCrawl()), `${SITE}/a?b=1`);
    assert.equal(auditUrl('https://example.test:8443/a', makeCrawl()), 'https://example.test:8443/a', 'another port is another site');
  });

  it('uses the site-wide Search Console import only when its pages are on the audited site', async () => {
    const dir = await project('other-site-import', [{ query: 'decaf beans', clicks: 3, impressions: 300, position: 11 }]);
    const elsewhere = makeCrawl({ id: 'c-1', site_origin: 'https://other.test', site_host: 'other.test', start_url: 'https://other.test/', pages: [makePage({ url: 'https://other.test/', titles: ['Other'] })] });
    const fake = makeDeps({ jobs: [jobFor(elsewhere)], results: [elsewhere], profile: null });
    fake.deps.checks = allChecks();
    const result = /** @type {any} */ (await toolNamed(createTools(fake.deps), 'audit_run').handler({ job_id: 'c-1', project_dir: dir, modules: ['seo'], check_core_web_vitals: false }));
    assert.ok(result.notes.includes(SEARCH_IMPORT_OTHER_SITE));
    assert.equal(stat(fake.runs[0].checks, 'seo.keywords.search_without_page')?.status, 'skipped', 'the checks behave as without the import');
  });

  it('a store the file system refuses is a note naming the file in the project, never an absolute path', async () => {
    const { fake, run } = setup({ profile: null });
    fake.deps.loadSearchImport = async () => { throw Object.assign(new Error(`EACCES: permission denied, open '${root}/secret/.seekwide/imports/google_search_console.json'`), { code: 'EACCES', errno: -13, syscall: 'open' }); };
    const result = await run(await project('eacces', null));
    const note = result.notes.find((/** @type {string} */ text) => text.startsWith(SEARCH_IMPORT_UNREADABLE));
    assert.equal(note, `${SEARCH_IMPORT_UNREADABLE} .seekwide/imports/google_search_console.json could not be read (EACCES).`);
    assert.ok(!result.notes.join(' ').includes(root));
  });
});

describe('audit_run with a Bing Keyword Research import', () => {
  it('passes the keywords to researched_without_page, and a damaged import is a note', async () => {
    const dir = await project('research', null);
    await writeFile(path.join(dir, 'KeywordStats.csv'), bingKeywordResearchDownload([...KEYWORD_ROWS, ['Pricing plans', '[1,2,3,4,5,6]', '100'], ['acme hose', '[1]', '9000']]));
    const { fake, run } = setup();
    await toolNamed(createTools(fake.deps), 'search_data_import').handler({ path: 'KeywordStats.csv', source: 'bing_keyword_research', project_dir: dir });
    await run(dir);
    const finding = fake.runs[0].findings.find((f) => f.check_id === 'seo.keywords.researched_without_page');
    assert.equal(finding?.evidence.observed, '“garden hose reel” (Bing: 5,120 impressions, rising); “hose reel” (Bing: 3,400 impressions, falling); “wall hose reel” (Bing: 2,950 impressions, flat); “brass hose fitting” (Bing: 2,410 impressions, rising); “manguera jardín” (Bing: 2,275 impressions, flat)',
      'the brand search and the keyword a page uses are left out');

    await writeFile(path.join(dir, '.seekwide', 'imports', 'bing_keyword_research.json'), '{not json');
    const again = setup();
    const result = await again.run(dir);
    const note = result.notes.find((/** @type {string} */ text) => text.startsWith(KEYWORD_IMPORT_UNREADABLE));
    assert.match(note ?? '', /bing_keyword_research\.json is damaged or was not written by Seekwide/);
    assert.equal(stat(result.skipped_checks, 'seo.keywords.researched_without_page')?.reason, note);
  });
});

describe('keywordsFor', () => {
  it('uses the profile only for its own site, and reads a deployed address of a local crawl on the local server', () => {
    const crawl = makeCrawl();
    const own = keywordsFor(/** @type {any} */ ({ ...PROFILE, brand: { name: 'Acme', alternate_names: ['Acme Co'] } }), crawl);
    assert.deepEqual(own, { pageTargets: [{ ...PROFILE.page_targets[0], source: 'profile' }], targetQueries: ['espresso machine'], brands: ['Acme', 'Acme Co'], note: null });
    assert.deepEqual(keywordsFor(/** @type {any} */ ({ ...PROFILE, site_url: 'https://other.test' }), crawl), { pageTargets: [], targetQueries: [], brands: [], note: KEYWORDS_OTHER_SITE });
    assert.equal(keywordsFor(/** @type {any} */ ({ ...PROFILE, site_url: 'https://other.test', page_targets: [], target_queries: [] }), crawl).note, null);
    assert.deepEqual(keywordsFor(null, crawl), { pageTargets: [], targetQueries: [], brands: [], note: null });
    const local = makeCrawl({ site_origin: 'http://localhost:3000', site_host: 'localhost:3000', start_url: 'http://localhost:3000/', options: { max_pages: 25, rate_per_sec: 1, include_subdomains: false, local: true, deployed_origin: SITE } });
    assert.deepEqual(keywordsFor(/** @type {any} */ (PROFILE), local).pageTargets, [{ url: 'http://localhost:3000/pricing', query: 'pricing plans', source: 'profile' }]);
  });
});
