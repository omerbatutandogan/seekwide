import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { LIMITS, USER_AGENT } from '../../plugin/server/src/config.js';
import { createHostGates } from '../../plugin/server/src/net/polite.js';
import { createRobotsCache } from '../../plugin/server/src/net/robots-cache.js';
import { STOPPED_PREFIX, fileHeader, readWordpressVersions } from '../../plugin/server/src/net/wordpress-files.js';
import { startServer } from '../helpers/http-server.js';
import { fakeFetch } from './fake-fetch.js';

const SITE = 'https://shop.example';

test('fileHeader reads a header line as WordPress does: first match, any case, comment marks allowed', () => {
  assert.equal(fileHeader('=== Plugin ===\nContributors: a\nStable tag: 5.8.4\nStable tag: 9.9\n', 'Stable tag'), '5.8.4');
  assert.equal(fileHeader('/*\nTheme Name: T\n * version:   2.1 */\n', 'Version'), '2.1');
  assert.equal(fileHeader('Requires at least: 6.0\n', 'Stable tag'), null);
});

/** @param {Record<string, Partial<import('../../plugin/server/src/types.js').FetchResult> & {text?: string}>} table @param {object} [extra] */
const readWith = async (table, components, extra = {}) => {
  const fake = fakeFetch(table);
  let open = 0;
  let most = 0;
  /** @param {string} url @param {any} options */
  const fetch = async (url, options) => {
    open += 1;
    most = Math.max(most, open);
    await new Promise((resolve) => setImmediate(resolve));
    open -= 1;
    return fake.fetch(url, options);
  };
  const versions = await readWordpressVersions(SITE, components, {
    fetch, sleep: async () => {}, hosts: createHostGates(), robotsCache: createRobotsCache(), perHostDelayMs: 0, ...extra,
  });
  return { versions, calls: fake.calls, most };
};

const ROBOTS = { [`${SITE}/robots.txt`]: { text: 'User-agent: *\nDisallow: /wp-content/plugins/secret/\n' } };

test('robots.txt first, then one GET at a time for each readme.txt and style.css, reading at most 8 KiB, never another host', async () => {
  const { versions, calls, most } = await readWith({
    ...ROBOTS,
    [`${SITE}/wp-content/plugins/contact-form-7/readme.txt`]: { text: '=== Contact Form 7 ===\nStable tag: 5.8.4\n' },
    [`${SITE}/wp-content/plugins/trunky/readme.txt`]: { text: 'Stable tag: trunk\n' },
    [`${SITE}/wp-content/plugins/soft404/readme.txt`]: { text: '<!doctype html><title>Home</title>' },
    [`${SITE}/wp-content/themes/astra/style.css`]: { text: '/*\nTheme Name: Astra\nVersion: 4.5.2\n*/' },
  }, [
    { kind: 'theme', slug: 'astra' }, { kind: 'plugin', slug: 'contact-form-7' }, { kind: 'plugin', slug: 'trunky' },
    { kind: 'plugin', slug: 'gone' }, { kind: 'plugin', slug: 'soft404' }, { kind: 'plugin', slug: 'secret' },
  ]);
  assert.equal(most, 1, 'one request at a time');
  assert.deepEqual(calls.map((call) => call.url), [
    `${SITE}/robots.txt`, `${SITE}/wp-content/themes/astra/style.css`, `${SITE}/wp-content/plugins/contact-form-7/readme.txt`,
    `${SITE}/wp-content/plugins/trunky/readme.txt`, `${SITE}/wp-content/plugins/gone/readme.txt`, `${SITE}/wp-content/plugins/soft404/readme.txt`,
  ], 'the file robots.txt disallows is never requested');
  for (const call of calls.slice(1)) {
    assert.equal(call.options.maxBytes, LIMITS.wordpressFileReadBytes);
    assert.equal(call.options.maxRedirects, 0);
    assert.equal(call.options.userAgent, undefined, 'the crawler\'s own user agent, which safeFetch sends');
  }
  const outcome = (/** @type {string} */ key) => [versions.get(key)?.outcome, versions.get(key)?.version];
  assert.deepEqual(outcome('theme:astra'), ['read', '4.5.2']);
  assert.deepEqual(outcome('plugin:contact-form-7'), ['read', '5.8.4']);
  assert.deepEqual(outcome('plugin:trunky'), ['no_version', null]);
  assert.deepEqual(outcome('plugin:gone'), ['not_found', null]);
  assert.deepEqual(outcome('plugin:soft404'), ['not_found', null]);
  assert.deepEqual(outcome('plugin:secret'), ['disallowed', null]);
});

test('no more than max components are requested; the rest are not requested, with the reason', async () => {
  const components = Array.from({ length: 35 }, (_, i) => ({ kind: /** @type {const} */ ('plugin'), slug: `p${i}` }));
  const { versions, calls } = await readWith(ROBOTS, components, { max: 30 });
  assert.equal(calls.length, 31, 'robots.txt and 30 files');
  assert.equal(versions.get('plugin:p30')?.outcome, 'not_requested');
  assert.match(String(versions.get('plugin:p34')?.reason), /only 30/);
});

test('a redirect off the site is not followed', async () => {
  const { versions, calls } = await readWith({
    ...ROBOTS, [`${SITE}/wp-content/plugins/a/readme.txt`]: { status: 301, headers: { location: 'https://other.test/readme.txt' } },
  }, [{ kind: 'plugin', slug: 'a' }]);
  assert.ok(calls.every((call) => new URL(call.url).origin === SITE), 'every request stays on the site');
  assert.equal(versions.get('plugin:a')?.outcome, 'unverifiable');
});

/** @type {Awaited<ReturnType<typeof startServer>>} */
let server;
before(async () => {
  server = await startServer({
    '/robots.txt': { body: 'User-agent: *\nAllow: /\n' },
    '/wp-content/plugins/a/readme.txt': { headers: { 'content-type': 'text/plain' }, body: `Stable tag: 1.2.3\n${'x'.repeat(20_000)}` },
  });
});
after(() => server.close());

test('on a server: the crawler\'s user agent is sent and the version read from the head of the file', async () => {
  const versions = await readWordpressVersions(server.origin, [{ kind: 'plugin', slug: 'a' }], {
    sleep: async () => {}, hosts: createHostGates(), robotsCache: createRobotsCache(), perHostDelayMs: 0, fetchOptions: { allowLoopback: server.origin },
  });
  assert.equal(versions.get('plugin:a')?.version, '1.2.3');
  assert.deepEqual(server.requests.map((request) => request.url), ['/robots.txt', '/wp-content/plugins/a/readme.txt']);
  assert.ok(server.requests.every((request) => request.headers['user-agent'] === USER_AGENT));
});

test('a 429, a 503 or a bot challenge stops the reading: nothing more is requested, and the rest say why', async () => {
  const components = [{ kind: /** @type {const} */ ('plugin'), slug: 'a' }, { kind: /** @type {const} */ ('plugin'), slug: 'b' }, { kind: /** @type {const} */ ('plugin'), slug: 'c' }];
  for (const [answer, words] of /** @type {[any, RegExp][]} */ ([
    [{ status: 429, text: '' }, /HTTP 429/],
    [{ status: 503, text: '' }, /HTTP 503/],
    [{ status: 403, headers: { 'cf-mitigated': 'challenge' }, text: '' }, /a bot challenge/],
  ])) {
    const { versions, calls } = await readWith({
      ...ROBOTS,
      [`${SITE}/wp-content/plugins/a/readme.txt`]: answer,
      [`${SITE}/wp-content/plugins/b/readme.txt`]: { text: 'Stable tag: 1.0\n' },
    }, components);
    assert.deepEqual(calls.map((call) => call.url), [`${SITE}/robots.txt`, `${SITE}/wp-content/plugins/a/readme.txt`], 'nothing after the refusal');
    assert.equal(versions.get('plugin:a')?.outcome, 'unverifiable');
    for (const slug of ['b', 'c']) {
      const rest = versions.get(`plugin:${slug}`);
      assert.equal(rest?.outcome, 'not_requested');
      assert.ok(rest?.reason?.startsWith(STOPPED_PREFIX));
      assert.match(String(rest?.reason), words);
    }
  }
});

test('a component in a subfolder install is read under its folder', async () => {
  const { versions, calls } = await readWith({
    ...ROBOTS,
    [`${SITE}/tr/wp-content/plugins/tablepress/readme.txt`]: { text: 'Stable tag: 2.4\n' },
    [`${SITE}/tr/wp-content/themes/capital/style.css`]: { text: 'Version: 1.2\n' },
  }, [{ kind: 'theme', slug: 'capital', base: '/tr' }, { kind: 'plugin', slug: 'tablepress', base: '/tr' }]);
  assert.deepEqual(calls.map((call) => call.url).slice(1), [`${SITE}/tr/wp-content/themes/capital/style.css`, `${SITE}/tr/wp-content/plugins/tablepress/readme.txt`]);
  assert.equal(versions.get('plugin:tablepress')?.version, '2.4');
  assert.equal(versions.get('theme:capital')?.url, `${SITE}/tr/wp-content/themes/capital/style.css`);
});
