// Addresses that robots.txt disallows are not requested, so nothing makes a
// loop over them pause: each loop here lets other work run between two of them,
// because one event loop serves every tool call of the server. The loops of the
// crawl itself are tested in test/crawl/turns.test.js.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { checkImageFiles } from '../../plugin/server/src/net/image-check.js';
import { checkExternalLinks } from '../../plugin/server/src/net/link-check.js';
import { createHostGates } from '../../plugin/server/src/net/polite.js';
import { loadRobots } from '../../plugin/server/src/net/robots.js';
import { loadSitemaps } from '../../plugin/server/src/net/sitemap.js';
import { readWordpressVersions } from '../../plugin/server/src/net/wordpress-files.js';
import { besideOtherWork, robotsTellingWhenAsked } from '../helpers/turns.js';
import { fakeFetch, fetchResult } from './fake-fetch.js';

const S = 'https://site.test';
const CLOSED = Array.from({ length: 30 }, (_, i) => `${S}/closed/${i}`);

test('other work gets a turn between the links, the images and the WordPress files that robots.txt disallows', async () => {
  const plugins = CLOSED.map((_, i) => ({ kind: /** @type {const} */ ('plugin'), slug: `p${i}` }));
  /** @type {Record<string, (options: any) => Promise<Map<string, {outcome: string}>>>} */
  const checks = {
    links: (options) => checkExternalLinks(CLOSED, options),
    images: (options) => checkImageFiles(CLOSED, options),
    'WordPress files': (options) => readWordpressVersions(S, plugins, options),
  };
  for (const [what, check] of Object.entries(checks)) {
    const { fetch, calls } = fakeFetch({ [`${S}/robots.txt`]: { text: 'User-agent: *\nDisallow: /\n' } });
    await besideOtherWork(async (turn) => {
      /** @type {number[]} */
      const askedOn = [];
      const robotsCache = robotsTellingWhenAsked(() => askedOn.push(turn()));
      const results = await check({ fetch, robotsCache, hosts: createHostGates(), sleep: async () => {} });
      assert.equal(results.size, CLOSED.length, what);
      assert.equal(askedOn.length, CLOSED.length, what);
      assert.equal(new Set(askedOn).size, CLOSED.length, `${what}: each question on a turn of its own`);
    });
    assert.deepEqual(calls.map((call) => call.url), [`${S}/robots.txt`], what);
  }
});

test('other work gets a turn between the sitemap files that robots.txt disallows', async () => {
  const { fetch, calls } = fakeFetch({});
  await besideOtherWork(async (turn) => {
    /** @type {number[]} */
    const askedOn = [];
    const { files } = await loadSitemaps(CLOSED, { fetch, isAllowed: () => { askedOn.push(turn()); return false; } });
    assert.deepEqual(files.map((file) => [file.url, file.type]), CLOSED.map((url) => [url, 'disallowed']));
    assert.equal(new Set(askedOn).size, CLOSED.length);
  });
  assert.deepEqual(calls, []);
});

test('other work gets a turn after every 100 addresses of a sitemap, and after every 100 lines of a text one', async () => {
  const urls = Array.from({ length: 1000 }, (_, i) => `${S}/page/${i}`);
  /** @type {[string, string, number][]} the file, its text and the turns it needs: a text sitemap is read line by line first */
  const files = [
    ['sitemap.xml', `<urlset>${urls.map((url) => `<url><loc>${url}</loc></url>`).join('')}</urlset>`, 9],
    ['sitemap.txt', urls.join('\n'), 18],
  ];
  for (const [name, text, needed] of files) {
    await besideOtherWork(async (turn) => {
      const before = turn();
      const summary = await loadSitemaps([`${S}/${name}`], { fetch: async (url) => fetchResult(url, { text }) });
      const had = turn() - before;
      assert.deepEqual(summary.urls, urls, name);
      assert.deepEqual(summary.files.map((file) => [file.type, file.count, file.error]), [['urlset', 1000, null]], name);
      assert.ok(had >= needed, `${name}: ${had} turns, not ${needed}`);
    });
  }
});

test('other work gets a turn between the Sitemap lines of a robots.txt', async () => {
  const text = CLOSED.map((url) => `Sitemap: ${url}\n`).join('');
  await besideOtherWork(async (turn) => {
    const before = turn();
    const { summary } = await loadRobots(S, { fetch: async (url) => fetchResult(url, { text }) });
    assert.deepEqual(summary.sitemaps, CLOSED);
    assert.ok(turn() - before >= CLOSED.length, `${turn() - before} turns for ${CLOSED.length} lines`);
  });
});
