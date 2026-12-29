// A loop over addresses that requests nothing for them (robots.txt disallows
// them, or the crawl asks about no more files) lets other work run between two
// of them: one event loop serves every tool call of the server. The loops of
// the link, image and WordPress checks are tested in test/net/turns.test.js.

import assert from 'node:assert/strict';
import { after, test } from 'node:test';

import { aiRobots } from '../../plugin/server/src/crawl/ai-robots.js';
import { createFrontier } from '../../plugin/server/src/crawl/frontier.js';
import { createRecords } from '../../plugin/server/src/crawl/records.js';
import { loadRobots } from '../../plugin/server/src/net/robots.js';
import { makeLink, makePage } from '../helpers/factories.js';
import { besideOtherWork, robotsTellingWhenAsked } from '../helpers/turns.js';
import { fakeFetch, fetchResult } from '../net/fake-fetch.js';
import { crawl, html, removeTempDirs } from './harness.js';

after(removeTempDirs);

const S = 'http://site.test';
const PRIVATE = Array.from({ length: 30 }, (_, i) => `${S}/private/p${String(i).padStart(2, '0')}`);
/** Files the crawl asks the server about before it reads them, more than it does so for in one crawl. */
const FILES = Array.from({ length: 70 }, (_, i) => `${S}/data/f${String(i).padStart(2, '0')}.json`);

/**
 * Crawl a start page that links to `links`; `askedOn` lists the turn each question to robots.txt about one of them was asked on.
 * @param {string[]} links @param {number} [maxPages]
 */
function crawlPast(links, maxPages) {
  const page = html(links);
  const { fetch, calls } = fakeFetch({
    [`${S}/robots.txt`]: { headers: { 'content-type': 'text/plain' }, text: 'User-agent: *\nDisallow: /private/\n' },
    [`${S}/`]: { ...page, text: page.body },
  });
  return besideOtherWork(async (turn) => {
    /** @type {number[]} */
    const askedOn = [];
    const robotsCache = robotsTellingWhenAsked((url) => {
      if (links.includes(url)) askedOn.push(turn());
    });
    const { job, result } = await crawl({ url: S, ...(maxPages === undefined ? {} : { maxPages }) }, { fetch, robotsCache });
    return { job, result, calls, askedOn };
  });
}

test('other work gets a turn between the addresses a crawl skips as disallowed, and the result is complete', async () => {
  const { job, result, calls, askedOn } = await crawlPast(PRIVATE);
  assert.equal(askedOn.length, PRIVATE.length);
  assert.equal(new Set(askedOn).size, PRIVATE.length);
  assert.equal(job?.status, 'done');
  assert.deepEqual(result?.robots_blocked, PRIVATE);
  assert.deepEqual(result?.pages.map((page) => page.url), [`${S}/`]);
  assert.deepEqual(result?.disallowed_links, []);
  assert.equal(result?.truncated, false);
  assert.equal(calls.some((call) => call.url.includes('/private/')), false);
});

test('other work gets a turn between the files a crawl passes over once it has asked about enough of them', async () => {
  const { job, calls, askedOn } = await crawlPast(FILES);
  assert.equal(job?.status, 'done');
  assert.equal(askedOn.length, FILES.length);
  assert.equal(new Set(askedOn).size, FILES.length);
  const requested = new Set(calls.map((call) => call.url).filter((url) => FILES.includes(url)));
  assert.ok(requested.size < FILES.length, 'some are passed over without a request');
});

test('other work gets a turn between the addresses a crawl at its page limit looks through for one it may fetch', async () => {
  const { job, result, askedOn } = await crawlPast(PRIVATE, 1);
  assert.equal(askedOn.length, PRIVATE.length);
  assert.equal(new Set(askedOn).size, PRIVATE.length);
  assert.equal(job?.status, 'done');
  assert.equal(result?.truncated, false);
  assert.deepEqual(result?.robots_blocked, []);
});

test('other work gets a turn between the targets disallowedLinks asks about, and the list is sorted as before', async () => {
  await besideOtherWork(async (turn) => {
    /** @type {number[]} */
    const askedOn = [];
    const robots = { isAllowed: () => { askedOn.push(turn()); return false; } };
    const records = createRecords({
      maxPages: 10, maxStoredChars: 1e9, frontier: createFrontier(), crawlable: () => false,
      knownRobots: () => /** @type {any} */ (robots),
    });
    records.add([makePage({ url: `${S}/`, links: PRIVATE.toReversed().map((url) => makeLink({ url, internal: true, rel: ['nofollow'] })) })]);
    assert.deepEqual(await records.disallowedLinks(), PRIVATE);
    assert.equal(askedOn.length, PRIVATE.length);
    assert.equal(new Set(askedOn).size, PRIVATE.length);
  });
});

test('other work gets a turn between the pages the AI crawlers are asked about, and between the patterns compared for them', async () => {
  const patterns = Array.from({ length: 20 }, (_, i) => `/closed${i}/`);
  const text = `User-agent: *\n${patterns.map((pattern) => `Disallow: ${pattern}`).join('\n')}\n\nUser-agent: GPTBot\nAllow: /\n`;
  const loaded = await loadRobots(S, { fetch: async (url) => fetchResult(url, { text }) });
  const pages = PRIVATE.map((url) => makePage({ url }));
  await besideOtherWork(async (turn) => {
    /** @type {Map<string, number>} The turn each page was asked about last. */
    const askedOn = new Map();
    const allowsAgents = (/** @type {string} */ url, /** @type {string[]} */ agents) => { askedOn.set(url, turn()); return loaded.allowsAgents(url, agents); };
    const ai = await aiRobots({ ...loaded, allowsAgents }, S, pages);
    assert.equal(ai?.pages_asked, pages.length);
    assert.equal(new Set(askedOn.values()).size, pages.length);
    const before = turn();
    assert.deepEqual(await loaded.generalGroup().dropped([['GPTBot'], ['nobody']]), [patterns, null]);
    assert.ok(turn() - before >= patterns.length, 'a turn for each pattern at least');
  });
});
