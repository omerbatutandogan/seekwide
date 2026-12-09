import assert from 'node:assert/strict';
import { test } from 'node:test';

import { allChecks } from '../../plugin/server/src/checks/registry.js';
import { createToolDeps } from '../../plugin/server/src/deps.js';
import { createTools } from '../../plugin/server/src/tools/index.js';
import {
  VERSIONS_NOT_ASKED, VERSIONS_REFUSED, WORDPRESS_OLD_CRAWL, collectWordpress, wordpressNotes,
} from '../../plugin/server/src/tools/audit-wordpress.js';
import { SITE, makeCrawl, makePage } from '../helpers/factories.js';
import { RECORD, feedOf } from '../helpers/wordfence.js';
import { jobFor, makeDeps, toolNamed } from './fakes.js';
import { makeFinding, makeRun } from '../helpers/run-factory.js';
import { STOPPED_PREFIX } from '../../plugin/server/src/net/wordpress-files.js';

/** @import { ComponentVersion } from '../../plugin/server/src/types.js' */

const KEY = 'wf-KeyThatMustNeverShow-0123456789';
const plugins = (/** @type {number} */ count) => Array.from({ length: count }, (_, i) => ({ kind: /** @type {const} */ ('plugin'), slug: `p${i}`, origin: SITE }));
const wordpressCrawl = (extra = {}, components = [{ kind: /** @type {const} */ ('plugin'), slug: 'contact-form-7', origin: SITE }, { kind: /** @type {const} */ ('plugin'), slug: 'cdn-only', origin: 'https://cdn.other.test' }]) => makeCrawl({
  id: 'c-wp',
  pages: [makePage({ url: `${SITE}/`, platform_signs: ['wordpress.generator'], wordpress: { generator: '6.4.2', core_files: [], components } })],
  ...extra,
});
const FEED = { ok: /** @type {const} */ (true), feed: feedOf([RECORD]) };

/** @param {string} origin @param {{kind: 'plugin'|'theme', slug: string}[]} components @returns {Map<string, ComponentVersion>} */
const stableTags = (origin, components) => new Map(components.map(({ kind, slug }) => [`${kind}:${slug}`, {
  kind, slug, url: `${origin}/wp-content/plugins/${slug}/readme.txt`, version: '5.8.3', outcome: /** @type {const} */ ('read'), reason: null,
}]));

test('a site that is not WordPress downloads nothing and reads nothing', async () => {
  const fake = makeDeps({ wordfence: FEED });
  const collected = await collectWordpress(/** @type {any} */ (fake.deps), makeCrawl({ pages: [makePage({ url: `${SITE}/` })] }), { requested: true, check: true });
  assert.equal(collected.data?.feed, null);
  assert.equal(fake.calls.loadWordfenceFeed, undefined);
  assert.equal(fake.calls.readWordpressVersions, undefined);
  assert.deepEqual(wordpressNotes(collected), []);
});

test('without the feed nothing is requested from the site, and the reason is the loader\'s', async () => {
  const fake = makeDeps({ wordfence: { ok: false, reason: 'set wordfence_api_key' } });
  const collected = await collectWordpress(/** @type {any} */ (fake.deps), wordpressCrawl(), { requested: true, check: true });
  assert.deepEqual([collected.data, collected.reason], [null, 'set wordfence_api_key']);
  assert.equal(fake.calls.readWordpressVersions, undefined);
  assert.deepEqual(wordpressNotes(collected), ['set wordfence_api_key']);
});

test('the versions are read on the site only, at most 30, after the feed; not when told not to or when the site refused the crawler', async () => {
  const fake = makeDeps({ wordfence: FEED, wordpressVersions: stableTags });
  const collected = await collectWordpress(/** @type {any} */ (fake.deps), wordpressCrawl(), { requested: true, check: true });
  const [[origin, components, options]] = /** @type {any[][]} */ (fake.calls.readWordpressVersions);
  assert.equal(origin, SITE);
  assert.deepEqual(components, [{ kind: 'plugin', slug: 'contact-form-7', base: '' }], 'the plugin on a CDN is not the site');
  assert.equal(options.max, 30);
  assert.equal(options.sameSite(`${SITE}/x`), true);
  assert.equal(options.sameSite('https://www.example.test/x'), true);
  assert.equal(options.sameSite('https://blog.example.test/x'), false);
  assert.equal(options.sameSite('https://other.test/x'), false);
  assert.match(wordpressNotes(collected)[0], /Versions read for 1 of 1 .*Stable tag", which can differ from the installed version.*nothing about the site was sent to Wordfence/);

  const many = makeDeps({ wordfence: FEED });
  await collectWordpress(/** @type {any} */ (many.deps), wordpressCrawl({}, plugins(40)), { requested: true, check: true });
  assert.equal(/** @type {any[][]} */ (many.calls.readWordpressVersions)[0][1].length, 40, 'all are handed on; the reader stops at max');
  assert.equal(/** @type {any[][]} */ (many.calls.readWordpressVersions)[0][2].max, 30);

  const off = makeDeps({ wordfence: FEED });
  const notAsked = await collectWordpress(/** @type {any} */ (off.deps), wordpressCrawl(), { requested: true, check: false });
  assert.equal(off.calls.readWordpressVersions, undefined);
  assert.equal(notAsked.data?.versions_reason, VERSIONS_NOT_ASKED);

  const refusedDeps = makeDeps({ wordfence: FEED });
  const refused = await collectWordpress(/** @type {any} */ (refusedDeps.deps), wordpressCrawl({ blocked: { reason: 'rate_limited', url: `${SITE}/x`, status: 429 } }), { requested: true, check: true });
  assert.equal(refusedDeps.calls.readWordpressVersions, undefined);
  assert.equal(refused.data?.versions_reason, VERSIONS_REFUSED);

  const local = 'http://localhost:8080';
  const localDeps = makeDeps({ wordfence: FEED });
  await collectWordpress(/** @type {any} */ (localDeps.deps), makeCrawl({
    site_origin: local, site_host: 'localhost:8080', options: { max_pages: 25, rate_per_sec: 1, include_subdomains: false, local: true },
    pages: [makePage({ url: `${local}/`, wordpress: { generator: null, core_files: [], components: [{ kind: 'plugin', slug: 'a', origin: local }] } })],
  }), { requested: true, check: true });
  const localOptions = /** @type {any[][]} */ (localDeps.calls.readWordpressVersions)[0][2];
  assert.deepEqual(localOptions.fetchOptions, { allowLoopback: local });
  assert.equal(localOptions.sameSite('http://localhost:9090/x'), false);
});

test('a crawl made before the reading on a site its platform signs call WordPress is skipped, with the reason', async () => {
  const fake = makeDeps({ wordfence: FEED });
  const collected = await collectWordpress(/** @type {any} */ (fake.deps), makeCrawl({ pages: [makePage({ url: `${SITE}/`, wordpress: undefined, platform_signs: ['wordpress.paths'] })] }), { requested: true, check: true });
  assert.equal(collected.reason, WORDPRESS_OLD_CRAWL);
  assert.equal(fake.calls.loadWordfenceFeed, undefined);
});

test('audit_run: the Wordfence key is bound into the loader and never reaches a tool result, the saved run or the notes', async () => {
  /** @type {any[]} */
  const loaderCalls = [];
  /** @type {any} */
  const loader = async (/** @type {any} */ options) => {
    loaderCalls.push(options);
    return FEED;
  };
  const real = createToolDeps({ SEEKWIDE_WORDFENCE_API_KEY: KEY, SEEKWIDE_DATA_DIR: '/nonexistent/seekwide-wf-test' }, undefined, loader);
  assert.ok(!JSON.stringify(real.env).includes(KEY));
  const crawl = wordpressCrawl();
  const fake = makeDeps({ jobs: [jobFor(crawl)], results: [crawl], wordpressVersions: stableTags });
  const deps = { ...fake.deps, checks: allChecks(), loadWordfenceFeed: real.loadWordfenceFeed };
  const result = await toolNamed(createTools(/** @type {any} */ (deps)), 'audit_run').handler({ job_id: 'c-wp', modules: ['security'] });
  assert.equal(loaderCalls.length, 1);
  assert.equal(loaderCalls[0].apiKey, KEY);
  assert.equal(loaderCalls[0].dataDir, '/nonexistent/seekwide-wf-test');
  assert.ok(!JSON.stringify(result).includes(KEY), 'not in the tool result');
  assert.ok(!JSON.stringify(fake.runs).includes(KEY), 'not in the saved run');
  const findings = fake.runs[0].findings.filter((finding) => finding.check_id === 'security.wordpress.plugin_vulnerable');
  assert.equal(findings.length, 1);
  assert.equal(findings[0].severity, 'critical');
  assert.deepEqual(result.modules.security_wordpress.count, { passed: 1, of: 2 }, 'core passes, the plugin fails, no theme was found');

  const without = createToolDeps({ SEEKWIDE_DATA_DIR: '/nonexistent/x' });
  const answer = await without.loadWordfenceFeed({});
  assert.equal(answer.ok, false);
  assert.match(!answer.ok ? answer.reason : '', /wordfence_api_key/);
});

test('the notes say when the site stopped the reading of version files', async () => {
  const refused = (/** @type {string} */ origin, /** @type {{kind: 'plugin'|'theme', slug: string}[]} */ components) => new Map(components.map(({ kind, slug }, i) => [`${kind}:${slug}`, {
    kind, slug, url: `${origin}/wp-content/plugins/${slug}/readme.txt`, version: null,
    outcome: /** @type {const} */ (i === 0 ? 'unverifiable' : 'not_requested'),
    reason: i === 0 ? 'the site answered HTTP 429' : `${STOPPED_PREFIX} (HTTP 429 for ${origin}/wp-content/plugins/p0/readme.txt), so no other plugin or theme file was requested`,
  }]));
  const fake = makeDeps({ wordfence: FEED, wordpressVersions: refused });
  const collected = await collectWordpress(/** @type {any} */ (fake.deps), wordpressCrawl({}, plugins(3)), { requested: true, check: true });
  assert.match(wordpressNotes(collected)[0], /Reading stopped: the site refused the crawler \(HTTP 429 for .*p0\/readme\.txt\), so no other plugin or theme file was requested\./);
});

test('findings_query returns the Wordfence records with their links and the licences whole, which the clipped evidence cannot hold', async () => {
  const licence = `Defiant licence text. ${'Long. '.repeat(100)}`;
  const finding = {
    id: 'f-wp', check_id: 'security.wordpress.plugin_vulnerable', module: 'security', title: 'WordPress plugin version listed as vulnerable', severity: 'critical',
    weight: 5, impact: 3, effort: 1, confidence: 'likely', status: 'fail', url: `${SITE}/wp-content/plugins/a/readme.txt`, selector: 'plugin:a', line: null, related_urls: [],
    fix: null, recommendation: 'Update.', doc_ref: 'https://www.wordfence.com/help/', detected_at: '2026-12-08T10:00:00.000Z', engine: 'code',
    evidence: { observed: {
      vulnerabilities: [{ title: 'A', cve: null, cvss: '9.8 (Critical)', affected: '<= 1.0', patched: '1.1', link: 'https://www.wordfence.com/threat-intel/vulnerabilities/id/x-1' }],
      copyright: [{ holder: 'defiant', notice: 'Copyright 2012-2026 Defiant Inc.', license: licence, license_url: 'https://www.wordfence.com/wordfence-intelligence-terms-and-conditions/' }],
    } },
  };
  const fake = makeDeps({ runs: [makeRun({ run_id: 'r-wp', findings: [/** @type {any} */ (finding), makeFinding()] })] });
  const result = /** @type {any} */ (await toolNamed(createTools(fake.deps), 'findings_query').handler({ run_id: 'r-wp' }));
  assert.match(result.wordfence.attribution, /Wordfence Intelligence/);
  assert.deepEqual(result.wordfence.records, [{ finding_id: 'f-wp', records: [{ title: 'A', cve: null, cvss: '9.8 (Critical)', affected: '<= 1.0', patched: '1.1', link: 'https://www.wordfence.com/threat-intel/vulnerabilities/id/x-1' }] }]);
  assert.equal(result.wordfence.copyrights[0].license, licence.trim(), 'the licence is whole');
  assert.ok(licence.length > 300);
  const plain = /** @type {any} */ (await toolNamed(createTools(makeDeps({ runs: [makeRun({ run_id: 'r1', findings: [makeFinding()] })] }).deps), 'findings_query').handler({ run_id: 'r1' }));
  assert.equal(plain.wordfence, undefined, 'only with such findings');
});
