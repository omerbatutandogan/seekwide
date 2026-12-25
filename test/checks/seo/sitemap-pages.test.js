import assert from 'node:assert/strict';
import { after, test } from 'node:test';

import { buildContext, runChecks } from '../../../plugin/server/src/checks/engine.js';
import { allChecks } from '../../../plugin/server/src/checks/registry.js';
import { crawl, removeTempDirs } from '../../crawl/harness.js';
import { SITE, makePage, makeRedirect } from '../../helpers/factories.js';
import { fakeFetch } from '../../net/fake-fetch.js';
import { audit } from './helpers.js';

after(removeTempDirs);

/**
 * A record for a URL the crawler was refused on.
 * @param {string} url
 * @param {number} status
 * @param {string} fetchError
 */
function unreadable(url, status, fetchError) {
  return makePage({
    url,
    status,
    is_html: false,
    fetch_error: fetchError,
    titles: [],
    meta_descriptions: [],
    canonicals: [],
    headings: [],
    indexability: { indexable: false, reasons: ['fetch_error'] },
  });
}

/**
 * @param {string[]} urls
 */
function sitemap(urls) {
  return { loaded: true, files: [{ url: `${SITE}/sitemap.xml`, status: 200, type: /** @type {const} */ ('urlset'), count: urls.length, error: null }], urls, truncated: false };
}

test('seo.indexing.noindex_in_sitemap fails noindex pages listed in the sitemap', () => {
  const pages = [
    makePage({ url: `${SITE}/listed-ok` }),
    makePage({ url: `${SITE}/listed-hidden`, x_robots: ['noindex'], indexability: { indexable: false, reasons: ['noindex_header'] } }),
    makePage({ url: `${SITE}/unlisted-hidden`, indexability: { indexable: false, reasons: ['noindex_meta'] } }),
  ];
  const { units, failed, findings } = audit('seo.indexing.noindex_in_sitemap', {
    pages,
    sitemap: sitemap([`${SITE}/listed-ok`, `${SITE}/listed-hidden`, `${SITE}/not-crawled`]),
  });
  assert.deepEqual(units, [`${SITE}/listed-hidden`, `${SITE}/listed-ok`]);
  assert.deepEqual(failed, [`${SITE}/listed-hidden`]);
  assert.match(findings[0].evidence.detail ?? '', /X-Robots-Tag/);
});

test('sitemap page checks are skipped when the crawl has no sitemap URLs', () => {
  for (const id of ['seo.indexing.noindex_in_sitemap', 'seo.sitemap.url_not_ok', 'seo.sitemap.url_canonicalized']) {
    const { stat } = audit(id, { pages: [makePage()] });
    assert.equal(stat.status, 'skipped', id);
  }
});

test('seo.sitemap.url_not_ok fails listed records that do not answer 200', () => {
  const pages = [
    makePage({ url: `${SITE}/ok` }),
    makePage({ url: `${SITE}/gone`, status: 404, indexability: { indexable: false, reasons: ['status_404'] } }),
    makeRedirect(`${SITE}/old`, `${SITE}/ok`),
    makePage({ url: `${SITE}/unlisted`, status: 500, indexability: { indexable: false, reasons: ['status_500'] } }),
    unreadable(`${SITE}/challenged`, 503, 'bot_challenge'),
    unreadable(`${SITE}/limited`, 429, 'rate_limited'),
  ];
  const { units, failed, findings } = audit('seo.sitemap.url_not_ok', {
    pages,
    sitemap: sitemap([`${SITE}/ok`, `${SITE}/gone`, `${SITE}/old`, `${SITE}/challenged`, `${SITE}/limited`]),
  });
  assert.deepEqual(units, [`${SITE}/gone`, `${SITE}/ok`, `${SITE}/old`]);
  assert.deepEqual(failed, [`${SITE}/gone`, `${SITE}/old`]);
  assert.deepEqual(findings.find((f) => f.url === `${SITE}/old`)?.evidence.observed, { status: 301, final_url: `${SITE}/ok` });
});

test('seo.sitemap.url_canonicalized fails listed pages whose canonical points elsewhere', () => {
  const pages = [
    makePage({
      url: `${SITE}/dup`,
      canonicals: [{ href: `${SITE}/main`, url: `${SITE}/main`, source: 'html', in_head: true, line: 6 }],
      indexability: { indexable: false, reasons: ['canonical_elsewhere'] },
    }),
    makePage({ url: `${SITE}/main` }),
  ];
  const { units, failed, findings } = audit('seo.sitemap.url_canonicalized', { pages, sitemap: sitemap([`${SITE}/dup`, `${SITE}/main`]) });
  assert.deepEqual(units, [`${SITE}/dup`, `${SITE}/main`]);
  assert.deepEqual(failed, [`${SITE}/dup`]);
  assert.deepEqual(findings[0].evidence.observed, [`${SITE}/main`]);
  assert.equal(findings[0].line, 6);
});

test('seo.sitemap.file_error passes for a valid text (.txt) sitemap', () => {
  const { units, failed } = audit('seo.sitemap.file_error', {
    pages: [makePage({ url: `${SITE}/` })],
    sitemap: {
      loaded: true,
      files: [{ url: `${SITE}/sitemap.txt`, status: 200, type: 'urlset', count: 1, error: null }],
      urls: [`${SITE}/`],
      truncated: false,
    },
  });
  assert.deepEqual(units, [`${SITE}/sitemap.txt`]);
  assert.deepEqual(failed, []);
});

test('the feed of a link blog, the only sitemap, accuses no page and leads the crawl to no other host', async () => {
  const html = (/** @type {string} */ body) => ({ headers: { 'content-type': 'text/html' }, text: body });
  const feed = `<rss version="2.0"><channel><link>${SITE}/</link>
    <item><link>${SITE}/posts/newest</link></item><item><link>https://elsewhere.test/article</link></item></channel></rss>`;
  const { fetch, calls } = fakeFetch({
    [`${SITE}/robots.txt`]: { headers: { 'content-type': 'text/plain' }, text: `Sitemap: ${SITE}/feed/\n` },
    [`${SITE}/feed/`]: { headers: { 'content-type': 'application/rss+xml' }, text: feed },
    [`${SITE}/`]: html('<a href="/posts/newest">New</a> <a href="/posts/older">Older</a>'),
    [`${SITE}/posts/newest`]: html('<a href="/">Home</a>'),
    [`${SITE}/posts/older`]: html('<a href="/">Home</a>'),
  });
  const { result } = await crawl({ url: `${SITE}/` }, { fetch });
  assert.ok(result);
  assert.deepEqual(result.sitemap.files.map(({ type, count }) => [type, count]), [['urlset', 2]]);
  assert.deepEqual(calls.filter(({ url }) => new URL(url).host !== new URL(SITE).host), []);

  const ids = /^(?:seo\.sitemap\..*|seo\.indexing\.noindex_in_sitemap|links\.orphan\.sitemap_only)$/;
  const { checks, findings } = runChecks(allChecks().filter(({ id }) => ids.test(id)), buildContext(result, {}), { detectedAt: '2026-12-25T00:00:00.000Z' });
  assert.deepEqual(checks.map(({ id, applicable }) => [id, applicable]).sort(), [
    ['links.orphan.sitemap_only', 1], ['seo.indexing.noindex_in_sitemap', 1], ['seo.sitemap.file_error', 1], ['seo.sitemap.missing', 1],
    ['seo.sitemap.url_canonicalized', 1], ['seo.sitemap.url_not_ok', 1],
  ], 'each has the newest post or the feed itself to judge, and nothing else');
  assert.deepEqual(findings, []);
});
