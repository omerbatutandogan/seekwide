import assert from 'node:assert/strict';
import { test } from 'node:test';

import { loadRobots } from '../../../plugin/server/src/net/robots.js';
import { loadSitemaps } from '../../../plugin/server/src/net/sitemap.js';
import { SITE, makeCrawl, makePage, makeRedirect } from '../../helpers/factories.js';
import { fakeFetch } from '../../net/fake-fetch.js';
import { audit } from './helpers.js';

const ROBOTS = makeCrawl().robots;
const ROBOTS_URL = `${SITE}/robots.txt`;

test('seo.robots.unreachable fails when robots.txt is unreachable', () => {
  const { findings, stat } = audit('seo.robots.unreachable', { robots: { ...ROBOTS, status: 'unreachable', http_status: 503 } });
  assert.equal(stat.failed, 1);
  assert.equal(findings[0].url, ROBOTS_URL);
  assert.equal(findings[0].selector, null);
  assert.deepEqual(findings[0].evidence.observed, { http_status: 503 });
});

test('seo.robots.unreachable passes for ok and missing robots.txt', () => {
  for (const status of /** @type {const} */ (['ok', 'missing'])) {
    const { stat } = audit('seo.robots.unreachable', { robots: { ...ROBOTS, status, http_status: status === 'ok' ? 200 : 404 } });
    assert.deepEqual([stat.applicable, stat.passed], [1, 1]);
  }
});

test('seo.robots.disallow_all fails for all crawlers or Googlebot', () => {
  const all = audit('seo.robots.disallow_all', { robots: { ...ROBOTS, disallows_all: true } });
  assert.equal(all.stat.failed, 1);
  assert.equal(all.findings[0].url, ROBOTS_URL);
  assert.match(all.findings[0].evidence.detail ?? '', /all crawlers/);

  const google = audit('seo.robots.disallow_all', { robots: { ...ROBOTS, disallows_all_googlebot: true } });
  assert.equal(google.stat.failed, 1);
  assert.match(google.findings[0].evidence.detail ?? '', /Googlebot/);
});

test('seo.robots.disallow_all fails when only a Crawl-delay stands between "User-agent: *" and the bots that are shut out, and its advice divides the two', async () => {
  /** @param {string} text @param {string} [productToken] */
  const read = (text, productToken) => loadRobots(SITE, { fetch: fakeFetch({ [ROBOTS_URL]: { text } }).fetch, productToken });
  for (const bots of [['BadBot'], ['AhrefsBot', 'SemrushBot', 'MJ12bot']]) {
    const shutOut = `${bots.map((bot) => `User-agent: ${bot}`).join('\n')}\nDisallow: /\n`;
    const { summary } = await read(`User-agent: *\nCrawl-delay: 10\n\n${shutOut}`);
    const { findings } = audit('seo.robots.disallow_all', { robots: summary });
    assert.deepEqual(findings.map(({ url, severity }) => [url, severity]), [[ROBOTS_URL, 'critical']]);
    assert.equal(summary.crawl_delay_sec, 10, 'the delay is kept');
    assert.match(findings[0].recommendation, /If it is meant for crawlers named below them, write an empty "Disallow:" line above the first of these: a Crawl-delay, Sitemap or blank line does not end the group above\.$/);

    const followed = `User-agent: *\nCrawl-delay: 10\n\nDisallow:\n${shutOut}`;
    const { summary: open } = await read(followed);
    const { stat } = audit('seo.robots.disallow_all', { robots: open });
    assert.deepEqual([stat.applicable, stat.failed, open.crawl_delay_sec], [1, 0, 10], 'the advice opens the site and keeps the delay');
    for (const bot of bots) assert.equal((await read(followed, bot)).isAllowed(`${SITE}/`), false, `${bot} stays out`);
  }
});

test('seo.robots.disallow_all passes an open robots.txt and has no unit unless robots.txt is ok', () => {
  assert.deepEqual(audit('seo.robots.disallow_all').stat.passed, 1);
  const missing = audit('seo.robots.disallow_all', { robots: { ...ROBOTS, status: 'missing', disallows_all: true } });
  assert.equal(missing.stat.applicable, 0);
});

test('seo.sitemap.missing fails with no sitemap files and passes with one', () => {
  const none = audit('seo.sitemap.missing');
  assert.equal(none.stat.failed, 1);
  assert.equal(none.findings[0].url, null);

  const files = [{ url: `${SITE}/sitemap.xml`, status: 200, type: /** @type {const} */ ('urlset'), count: 1, error: null }];
  const present = audit('seo.sitemap.missing', { sitemap: { loaded: true, files, urls: [`${SITE}/`], truncated: false } });
  assert.deepEqual([present.stat.applicable, present.stat.passed], [1, 1]);
});

test('seo.sitemap.missing has no unit when sitemaps were never looked for', () => {
  const blocked = { reason: /** @type {const} */ ('bot_challenge'), url: `${SITE}/`, status: 503 };
  const { stat, findings } = audit('seo.sitemap.missing', {
    blocked,
    pages: [],
    sitemap: { loaded: false, files: [], urls: [], truncated: false },
  });
  assert.equal(stat.status, 'run');
  assert.equal(stat.applicable, 0);
  assert.equal(findings.length, 0);
});

test('seo.sitemap.missing still fails a blocked crawl that looked for sitemaps and found none', () => {
  const blocked = { reason: /** @type {const} */ ('bot_challenge'), url: `${SITE}/deep`, status: 403 };
  const { stat, findings } = audit('seo.sitemap.missing', { blocked, pages: [makePage()] });
  assert.deepEqual([stat.applicable, stat.failed], [1, 1]);
  assert.equal(findings[0].url, null);
});

test('seo.sitemap.file_error has one unit per file on the site and fails unreachable and invalid files', () => {
  const files = [
    { url: `${SITE}/a.xml`, status: 200, type: /** @type {const} */ ('urlset'), count: 3, error: null },
    { url: `${SITE}/b.xml`, status: 200, type: /** @type {const} */ ('index'), count: 1, error: null },
    { url: `${SITE}/c.xml`, status: 404, type: /** @type {const} */ ('unreachable'), count: 0, error: null },
    { url: `${SITE}/d.xml`, status: 200, type: /** @type {const} */ ('invalid'), count: 0, error: 'Not a sitemap' },
    { url: 'https://cdn.other.test/sitemap.xml', status: 0, type: /** @type {const} */ ('external'), count: 0, error: 'On another host; not read' },
  ];
  const { stat, failed, findings } = audit('seo.sitemap.file_error', { sitemap: { loaded: true, files, urls: [], truncated: false } });
  assert.equal(stat.applicable, 4);
  assert.deepEqual(failed.sort(), [`${SITE}/c.xml`, `${SITE}/d.xml`]);
  assert.match(findings.find((f) => f.url === `${SITE}/d.xml`)?.evidence.detail ?? '', /Not a sitemap/);
});

test('seo.sitemap.file_error: a file with a bare & names the line and says how to write it, and is no missing sitemap', async () => {
  const url = `${SITE}/sitemap.xml`;
  const text = `<urlset>\n<url><loc>${SITE}/shoes?size=40&color=red</loc></url>\n</urlset>`;
  const sitemap = await loadSitemaps([url], { fetch: fakeFetch({ [url]: { text } }).fetch, probe: true, siteHost: new URL(SITE).host });
  const { findings: [finding] } = audit('seo.sitemap.file_error', { sitemap });
  assert.equal(finding.url, url);
  assert.match(finding.evidence.detail ?? '', /line 2 has a bare & or an entity XML does not know/);
  assert.equal(finding.evidence.expected, 'HTTP 200 with a valid XML sitemap, RSS or Atom feed, or text sitemap');
  assert.match(finding.recommendation, /In XML, write each & as &amp; and a character given by an HTML name, such as &eacute;, as the character itself\.$/);
  assert.deepEqual([audit('seo.sitemap.missing', { sitemap }).stat.applicable, audit('seo.sitemap.missing', { sitemap }).stat.failed], [1, 0]);
});

test('seo.indexing.homepage_noindex fails when the start page is noindex, following redirects', () => {
  const home = makePage({ url: `${SITE}/en/`, meta_robots: ['noindex'], indexability: { indexable: false, reasons: ['noindex_meta'] } });
  const redirect = makeRedirect(`${SITE}/`, `${SITE}/en/`);
  const { findings, stat } = audit('seo.indexing.homepage_noindex', { pages: [redirect, home] });
  assert.equal(stat.failed, 1);
  assert.equal(findings[0].url, `${SITE}/en/`);
  assert.deepEqual(findings[0].evidence.observed, { meta_robots: ['noindex'], x_robots: [] });
});

test('seo.indexing.homepage_noindex passes an indexable start page', () => {
  const { stat } = audit('seo.indexing.homepage_noindex', { pages: [makePage()] });
  assert.deepEqual([stat.applicable, stat.passed], [1, 1]);
});

test('seo.indexing.homepage_noindex has no unit when the start page is missing or not an HTML 200', () => {
  assert.equal(audit('seo.indexing.homepage_noindex').stat.applicable, 0);
  const error = makePage({ status: 500, indexability: { indexable: false, reasons: ['status_500', 'noindex_meta'] } });
  assert.equal(audit('seo.indexing.homepage_noindex', { pages: [error] }).stat.applicable, 0);
});

test('seo.https.site_not_https fails an http origin and passes an https one', () => {
  const plain = audit('seo.https.site_not_https', { site_origin: 'http://example.test', http_probe: null });
  assert.equal(plain.stat.failed, 1);
  assert.equal(plain.findings[0].url, 'http://example.test');
  assert.equal(audit('seo.https.site_not_https').stat.passed, 1);
});

test('seo.https.not_enforced fails when the http probe does not end on https', () => {
  const probe = { url: 'http://example.test/', status: 200, final_url: 'http://example.test/', enforced: false };
  const { findings, stat } = audit('seo.https.not_enforced', { http_probe: probe });
  assert.equal(stat.failed, 1);
  assert.equal(findings[0].url, 'http://example.test/');
  assert.deepEqual(findings[0].evidence.observed, { status: 200, final_url: 'http://example.test/' });
});

test('seo.https.not_enforced passes an enforced redirect and has no unit without a probe or https', () => {
  assert.equal(audit('seo.https.not_enforced').stat.passed, 1);
  assert.equal(audit('seo.https.not_enforced', { http_probe: null }).stat.applicable, 0);
  const probe = { url: 'http://example.test/', status: 200, final_url: 'http://example.test/', enforced: false };
  assert.equal(audit('seo.https.not_enforced', { site_origin: 'http://example.test', http_probe: probe }).stat.applicable, 0);
});

test('the https checks of the origin are skipped, with the live_site reason, for a site on this machine', () => {
  const local = { max_pages: 25, rate_per_sec: 1, include_subdomains: false, local: true };
  const probe = { url: 'http://localhost:3000/', status: 200, final_url: 'http://localhost:3000/', enforced: false };
  for (const id of ['seo.https.site_not_https', 'seo.https.not_enforced']) {
    const { stat, findings } = audit(id, { site_origin: 'http://localhost:3000', http_probe: probe, options: local });
    assert.equal(stat.status, 'skipped', id);
    assert.deepEqual([stat.applicable, stat.failed, findings.length], [0, 0, 0], id);
    assert.equal(stat.skip_reason, 'Needs the deployed site: this crawl was of a server on this machine, whose responses say nothing about the live site.', id);
  }
});

test('the https checks of the origin still fail a live site served over http or not redirecting to https', () => {
  const live = { max_pages: 25, rate_per_sec: 1, include_subdomains: false, local: false };
  const plain = audit('seo.https.site_not_https', { site_origin: 'http://example.test', http_probe: null, options: live });
  assert.deepEqual([plain.stat.status, plain.stat.failed], ['run', 1]);
  const probe = { url: 'http://example.test/', status: 200, final_url: 'http://example.test/', enforced: false };
  const open = audit('seo.https.not_enforced', { http_probe: probe, options: live });
  assert.deepEqual([open.stat.status, open.stat.failed], ['run', 1]);
});
