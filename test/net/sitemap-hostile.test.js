// Sitemaps built to cost memory or time: each limit has a case it stops and a case it leaves alone.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import zlib from 'node:zlib';

import { loadSitemaps } from '../../plugin/server/src/net/sitemap.js';
import { scanSitemap, scanTextSitemap } from '../../plugin/server/src/net/sitemap-scan.js';
import { assertWithin, cpuNow } from '../helpers/timing.js';
import { fakeFetch } from './fake-fetch.js';

const S = 'https://site.test';
const HEAD = '<?xml version="1.0"?>';

test('a gzip file that unpacks to more than the protocol allows is not read, a small one is', async () => {
  const bomb = zlib.gzipSync(Buffer.from(`${HEAD}<urlset>${'<a>'.repeat(18 * 1024 * 1024)}`), { level: 9 });
  const small = zlib.gzipSync(Buffer.from(`${HEAD}<urlset><url><loc>${S}/a</loc></url></urlset>`));
  const { fetch } = fakeFetch({ [`${S}/big.xml.gz`]: { body: bomb }, [`${S}/small.xml.gz`]: { body: small } });
  const result = await loadSitemaps([`${S}/big.xml.gz`, `${S}/small.xml.gz`], { fetch });
  assert.equal(result.files[0].type, 'invalid');
  assert.match(String(result.files[0].error), /unpacks to more than 50 MB/);
  assert.deepEqual(result.urls, [`${S}/a`]);
});

test('nested elements in a compressed file stop the scan at once, without the memory they used to take', async () => {
  // 50 MiB of nested elements in a 50 KiB download took 1.2 GB of memory.
  const nested = zlib.gzipSync(Buffer.from(`${HEAD}<urlset>${'<a>'.repeat(16 * 1024 * 1024)}`), { level: 9 });
  const { fetch } = fakeFetch({ [`${S}/nested.xml.gz`]: { body: nested } });
  const before = process.memoryUsage().rss;
  const result = await loadSitemaps([`${S}/nested.xml.gz`], { fetch });
  assert.match(String(result.files[0].error), /nested more than 16 deep/);
  assert.ok(process.memoryUsage().rss - before < 400 * 1024 * 1024);
});

test('a valid compressed sitemap of 50,000 addresses is read', async () => {
  const locs = Array.from({ length: 50_000 }, (_, i) => `<url><loc>${S}/products/item-${i}-${'x'.repeat(150)}</loc></url>`).join('');
  const body = zlib.gzipSync(Buffer.from(`${HEAD}<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${locs}</urlset>`));
  const { fetch } = fakeFetch({ [`${S}/sitemap.xml.gz`]: { body } });
  const result = await loadSitemaps([`${S}/sitemap.xml.gz`], { fetch });
  assert.deepEqual([result.files[0].type, result.files[0].count, result.urls.length], ['urlset', 50_000, 5000]);
});

test('elements nested deeper than any sitemap make the file invalid', () => {
  assert.match(String(scanSitemap(`${HEAD}<urlset>${'<a>'.repeat(100)}`, { partial: true }).error), /nested more than 16 deep/);
  const images = `${HEAD}<urlset xmlns:image="x"><url><loc>${S}/a</loc><image:image><image:loc>${S}/i.png</image:loc></image:image></url></urlset>`;
  assert.deepEqual(scanSitemap(images).locs, [`${S}/a`]);
  /** @type {[string, number][]} a feed may hold the HTML of a post, so it nests deeper */
  const limits = [['urlset', 16], ['sitemapindex', 16], ['rss', 256], ['feed', 256]];
  for (const [root, most] of limits) {
    const nested = (/** @type {number} */ depth) => `<${root}>${'<a>'.repeat(depth - 1)}<b/>${'</a>'.repeat(depth - 1)}</${root}>`;
    assert.equal(scanSitemap(nested(most)).error, null, root);
    assert.equal(scanSitemap(nested(most + 1)).error, `elements nested more than ${most} deep`, root);
  }
});

test('the scan takes time that grows with the size alone, whatever fills the file', () => {
  /** 5 MB of one text. @param {string} part */
  const fill = (part) => part.repeat(Math.ceil((5 * 1024 * 1024) / part.length));
  /** @type {[string, () => string, string|null, number][]} what fills it, the file, its error and how many addresses are kept */
  const files = [
    ['bare &', () => `<urlset>${fill('&')}</urlset>`, 'line 1 has a bare & or an entity XML does not know', 0],
    ['an & in each of many comments', () => `<urlset>${fill('<!--&--><a/>')}</urlset>`, null, 0],
    ['lines before a bare &', () => `<urlset>${fill('\n')}&</urlset>`, 'line 5242881 has a bare & or an entity XML does not know', 0],
    ['tags without a quote', () => `<urlset>${fill('<a/>')}</urlset>`, null, 0],
    ['tags with a > in quotes', () => `<urlset>${fill('<a b=">" c=\'>\'/>')}</urlset>`, null, 0],
    ['attributes with a > in quotes in one tag', () => `<feed><entry><link ${fill('a=">" ')}/></entry></feed>`, null, 0],
    ['empty attributes in one tag', () => `<feed><entry><link ${fill('a="" ')}/></entry></feed>`, null, 0],
    ['tags after a quote that is never closed', () => `<urlset><a b="${fill('<c>')}`, 'unterminated tag', 0],
    ['Atom links', () => `<feed><entry>${fill('<link href="x"/>')}</entry></feed>`, null, 50_000],
    ['elements nested in a post', () => `<feed><entry>${fill('<a>')}`, 'elements nested more than 256 deep', 0],
  ];
  for (const [what, file, error, addresses] of files) {
    const xml = file();
    const started = cpuNow();
    const scan = scanSitemap(xml);
    assertWithin(cpuNow() - started, 4000, `5 MB of ${what}`);
    assert.deepEqual([scan.error, scan.locs.length], [error, addresses], what);
  }
});

test('an index that names tens of thousands of files is listed only in part, and quickly', async () => {
  // 97,000 children on other hosts took 5 s and were all kept in the result.
  const children = Array.from({ length: 50_000 }, (_, i) => `<sitemap><loc>https://other${i}.test/s.xml</loc></sitemap>`).join('');
  const { fetch } = fakeFetch({ [`${S}/index.xml`]: { text: `${HEAD}<sitemapindex>${children}</sitemapindex>` } });
  const started = cpuNow();
  const result = await loadSitemaps([`${S}/index.xml`], { fetch, siteHost: 'site.test' });
  // Only a smoke check: the old time at this size (about 1.3 s) is below any budget a slow runner allows. The guard is
  // the two assertions below, which an index that is read whole and kept whole fails.
  assertWithin(cpuNow() - started, 6000, 'an index of 50,000 children');
  assert.equal(result.files.length, 100);
  assert.equal(result.truncated, true);
});

test('an index with a few children is read as before', async () => {
  const child = (/** @type {string} */ name) => `<sitemap><loc>${S}/${name}.xml</loc></sitemap>`;
  const { fetch } = fakeFetch({
    [`${S}/index.xml`]: { text: `${HEAD}<sitemapindex>${child('a')}${child('b')}</sitemapindex>` },
    [`${S}/a.xml`]: { text: `${HEAD}<urlset><url><loc>${S}/1</loc></url></urlset>` },
    [`${S}/b.xml`]: { text: `${HEAD}<urlset><url><loc>${S}/2</loc></url></urlset>` },
  });
  const result = await loadSitemaps([`${S}/index.xml`], { fetch });
  assert.deepEqual([result.files.length, result.urls, result.truncated], [3, [`${S}/1`, `${S}/2`], false]);
});

test('a loc too long to be a URL is dropped without keeping its text', () => {
  const scan = scanSitemap(`${HEAD}<urlset><url><loc>${S}/${'x'.repeat(1024 * 1024)}</loc></url><url><loc>${S}/ok</loc></url></urlset>`);
  assert.deepEqual(scan.locs, ['', `${S}/ok`]);
  const feed = scanSitemap(`${HEAD}<feed><entry><link href="${S}/${'x'.repeat(1024 * 1024)}"/><link href="${S}/ok"/></entry></feed>`);
  assert.deepEqual(feed.locs, ['', `${S}/ok`], 'nor is that of an Atom link');
});

test('an address on a host with thousands of letters outside ASCII costs next to nothing in a sitemap', async () => {
  // Read once from XML and twice from text, it took 2 to 3 s of CPU.
  const slow = `https://${Array.from({ length: 16_300 }, (_, i) => String.fromCodePoint(0x4e00 + i)).join('')}/`;
  const { fetch } = fakeFetch({
    [`${S}/sitemap.xml`]: { text: `${HEAD}<urlset><url><loc>${slow}</loc></url><url><loc>${S}/ok</loc></url></urlset>` },
    [`${S}/sitemap.txt`]: { text: `${S}/first\n${slow}\n` },
  });
  const started = cpuNow();
  const { files, urls } = await loadSitemaps([`${S}/sitemap.xml`, `${S}/sitemap.txt`], { fetch });
  assertWithin(cpuNow() - started, 300, 'two sitemaps with a host of 16,300 letters');
  assert.deepEqual(files.map((file) => [file.type, file.count, file.error]), [['urlset', 2, null], ['invalid', 0, 'not a valid text sitemap: line 2 is not a valid URL']]);
  assert.deepEqual(urls, [`${S}/ok`]);
});

test('a long line in a text sitemap scans in linear time and drops overlong URLs', async () => {
  const started = cpuNow();
  const scan = await scanTextSitemap(`${S}/${'x'.repeat(1024 * 1024)}\n${S}/ok\n`);
  assertWithin(cpuNow() - started, 2000, 'a 1 MB line in a text sitemap');
  assert.deepEqual(scan.locs, ['', `${S}/ok`]);
});
