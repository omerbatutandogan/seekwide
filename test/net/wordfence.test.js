import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, writeFile, mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

import { LIMITS } from '../../plugin/server/src/config.js';
import {
  DEFAULT_WAIT_MS, KEY_UNUSABLE, NO_KEY, WORDFENCE_FEED_URL, indexRecords, loadWordfenceFeed, retryAfterMs, slimRecord,
} from '../../plugin/server/src/net/wordfence.js';
import { fetchResult } from './fake-fetch.js';
import { DEFIANT_LICENSE, MITRE_LICENSE, RECORD } from '../helpers/wordfence.js';

const KEY = 'wf-test-key-not-real-123';
const dirs = /** @type {string[]} */ ([]);
after(() => Promise.all(dirs.map((dir) => rm(dir, { recursive: true, force: true }))));
const tempDir = async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'seekwide-wf-'));
  dirs.push(dir);
  return dir;
};

const FEED = JSON.stringify({ [RECORD.id]: RECORD, broken: { id: 'x', software: [] } });

test('a record keeps only what the checks use: its link built from the id, the informational flag, and each copyright whole', () => {
  assert.deepEqual(slimRecord(RECORD), {
    id: 'abc-123', title: RECORD.title, cve: 'CVE-2023-6449', cvss: { score: 9.8, rating: 'Critical' }, informational: false,
    link: 'https://www.wordfence.com/threat-intel/vulnerabilities/id/abc-123',
    software: [{ type: 'plugin', slug: 'contact-form-7', ranges: [{ from: '*', from_inclusive: true, to: '5.8.3', to_inclusive: true }], patched_versions: ['5.8.4'] }],
    copyright: [
      { holder: 'defiant', notice: 'Copyright 2012-2026 Defiant Inc.', license: DEFIANT_LICENSE, license_url: 'https://www.wordfence.com/wordfence-intelligence-terms-and-conditions/' },
      { holder: 'mitre', notice: 'Copyright 1999-2026 The MITRE Corporation', license: MITRE_LICENSE, license_url: 'https://www.cve.org/Legal/TermsOfUse' },
    ],
  });
  assert.ok(DEFIANT_LICENSE.length > 300, 'the licence is longer than the evidence clip and kept whole');
  // The link never comes from a reference, not even one on wordfence.com, nor from a third-party one.
  const elsewhere = slimRecord({ ...RECORD, id: 'a b/c', references: ['https://evil.example/wordfence.com'] });
  assert.equal(elsewhere?.link, 'https://www.wordfence.com/threat-intel/vulnerabilities/id/a%20b%2Fc');
  assert.equal(slimRecord({ ...RECORD, informational: true })?.informational, true);
  assert.equal(slimRecord({ id: 'x', software: [] }), null);
  const index = indexRecords([/** @type {any} */ (slimRecord(RECORD))]);
  assert.deepEqual([...index.keys()], ['plugin:contact-form-7']);
});

test('Retry-After in seconds or as a date', () => {
  const now = new Date('2026-12-08T10:00:00Z');
  assert.equal(retryAfterMs('120', now), 120_000);
  assert.equal(retryAfterMs('Tue, 08 Dec 2026 11:00:00 GMT', now), 3_600_000);
  assert.equal(retryAfterMs('soon', now), null);
  assert.equal(retryAfterMs(undefined, now), null);
});

/** A fake fetch that answers each call with the next response and records the calls. */
const scripted = (/** @type {Partial<import('../../plugin/server/src/types.js').FetchResult>[]} */ answers) => {
  /** @type {{url: string, options: any}[]} */
  const calls = [];
  /** @param {string} url @param {any} options */
  const fetch = async (url, options) => {
    calls.push({ url, options });
    return fetchResult(url, answers[calls.length - 1] ?? { status: 500, body: null });
  };
  return { fetch: /** @type {any} */ (fetch), calls };
};

let clock = new Date('2026-12-08T10:00:00Z');
const now = () => clock;

test('without a usable key nothing is read or sent, and the reason says how to set one', async () => {
  const { fetch, calls } = scripted([]);
  const dataDir = await tempDir();
  assert.deepEqual(await loadWordfenceFeed({ apiKey: null, dataDir, fetch }), { ok: false, reason: NO_KEY });
  assert.match(NO_KEY, /wordfence_api_key/);
  assert.match(NO_KEY, /\/plugin → Seekwide → Configure options/);
  assert.match(NO_KEY, /free/);
  assert.deepEqual(await loadWordfenceFeed({ apiKey: null, apiKeyUnusable: true, dataDir, fetch }), { ok: false, reason: KEY_UNUSABLE });
  assert.equal(calls.length, 0);
});

test('a download: one GET of the production feed with the key in the Authorization header only, no redirect, kept 24 hours', async () => {
  const dataDir = await tempDir();
  clock = new Date('2026-12-08T10:00:00Z');
  const { fetch, calls } = scripted([{ text: FEED, headers: { 'content-type': 'application/json' } }, { text: FEED }]);
  const first = await loadWordfenceFeed({ apiKey: KEY, dataDir, fetch, now });
  assert.equal(first.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, WORDFENCE_FEED_URL);
  assert.ok(!calls[0].url.includes(KEY), 'never in the URL');
  assert.equal(calls[0].options.bearer, KEY);
  assert.equal(calls[0].options.maxRedirects, 0);
  assert.equal(calls[0].options.maxBytes, LIMITS.wordfenceFeedMaxBytes);
  assert.equal(first.ok && first.feed.cached, false);
  assert.equal(first.ok && first.feed.index.get('plugin:contact-form-7')?.length, 1);

  const file = path.join(dataDir, 'wordfence', 'feed.json');
  const stored = await readFile(file, 'utf8');
  assert.ok(!stored.includes(KEY), 'the copy never holds the key');
  assert.ok(!stored.includes('long description'), 'only the fields the checks use are kept');
  if (process.platform !== 'win32') assert.equal((await stat(file)).mode & 0o777, 0o600);

  clock = new Date('2026-12-09T09:59:00Z');
  const cached = await loadWordfenceFeed({ apiKey: KEY, dataDir, fetch, now });
  assert.equal(calls.length, 1, 'a copy younger than 24 hours is used without a request');
  assert.equal(cached.ok && cached.feed.cached, true);
  assert.deepEqual(cached.ok && cached.feed.index.get('plugin:contact-form-7'), first.ok && first.feed.index.get('plugin:contact-form-7'), 'the copy reads back the same');

  clock = new Date('2026-12-09T10:00:01Z');
  const again = await loadWordfenceFeed({ apiKey: KEY, dataDir, fetch, now });
  assert.equal(calls.length, 2, 'an older copy is downloaded again');
  assert.equal(again.ok && again.feed.cached, false);
});

test('two audits at once share one download', async () => {
  const dataDir = await tempDir();
  const { fetch, calls } = scripted([{ text: FEED }]);
  const [a, b] = await Promise.all([loadWordfenceFeed({ apiKey: KEY, dataDir, fetch, now }), loadWordfenceFeed({ apiKey: KEY, dataDir, fetch, now })]);
  assert.equal(calls.length, 1);
  assert.equal(a.ok && b.ok, true);
});

test('a failed download never throws, is never retried, and says why; a 429 is respected until its Retry-After', async () => {
  /** @type {[Partial<import('../../plugin/server/src/types.js').FetchResult>, RegExp][]} */
  const failures = [
    [{ status: 401, text: '{}' }, /refused the API key \(HTTP 401\)/],
    [{ status: 403, text: '{}' }, /refused the API key \(HTTP 403\)/],
    [{ status: 500, text: '' }, /answered HTTP 500/],
    [{ status: 0, body: null, error: { code: 'timeout', message: 'slow' } }, /no complete answer in time/],
    [{ text: 'not json' }, /not JSON/],
    [{ text: '{"x": {"id": "x", "software": []}}' }, /no vulnerability record/],
    [{ text: 'x', truncated: true }, /the feed is larger than 150 MiB, the most this plugin reads/],
  ];
  for (const [answer, reason] of failures) {
    const { fetch, calls } = scripted([answer]);
    const result = await loadWordfenceFeed({ apiKey: KEY, dataDir: await tempDir(), fetch, now });
    assert.equal(result.ok, false);
    assert.match(!result.ok ? result.reason : '', reason);
    assert.match(!result.ok ? result.reason : '', /WordPress checks were skipped/);
    assert.ok(!JSON.stringify(result).includes(KEY));
    assert.equal(calls.length, 1, 'never retried');
  }

  const dataDir = await tempDir();
  clock = new Date('2026-12-08T10:00:00Z');
  const { fetch, calls } = scripted([{ status: 429, headers: { 'retry-after': '7200' }, text: '' }, { text: FEED }]);
  const limited = await loadWordfenceFeed({ apiKey: KEY, dataDir, fetch, now });
  assert.match(!limited.ok ? limited.reason : '', /asked to wait until 2026-12-08T12:00:00.000Z/);
  clock = new Date('2026-12-08T11:59:00Z');
  const waiting = await loadWordfenceFeed({ apiKey: KEY, dataDir, fetch, now });
  assert.match(!waiting.ok ? waiting.reason : '', /nothing was sent/);
  assert.equal(calls.length, 1, 'nothing is sent before Retry-After');
  clock = new Date('2026-12-08T12:00:01Z');
  assert.equal((await loadWordfenceFeed({ apiKey: KEY, dataDir, fetch, now })).ok, true);
  assert.equal(calls.length, 2);

  const bare = await tempDir();
  const noHeader = scripted([{ status: 429, text: '' }]);
  await loadWordfenceFeed({ apiKey: KEY, dataDir: bare, fetch: noHeader.fetch, now });
  const wait = JSON.parse(await readFile(path.join(bare, 'wordfence', 'wait.json'), 'utf8'));
  assert.equal(Date.parse(wait.until) - clock.getTime(), DEFAULT_WAIT_MS, 'a 429 without Retry-After waits an hour');
});

test('a damaged or foreign copy is not used', async () => {
  const dataDir = await tempDir();
  await mkdir(path.join(dataDir, 'wordfence'), { recursive: true });
  await writeFile(path.join(dataDir, 'wordfence', 'feed.json'), JSON.stringify({ schema: 99, downloaded_at: clock.toISOString(), records: [] }));
  const { fetch, calls } = scripted([{ text: FEED }]);
  assert.equal((await loadWordfenceFeed({ apiKey: KEY, dataDir, fetch, now })).ok, true);
  assert.equal(calls.length, 1);
});

test('the copy keeps each licence whole and the link, and reads them back', async () => {
  const dataDir = await tempDir();
  clock = new Date('2026-12-08T10:00:00Z');
  const { fetch } = scripted([{ text: FEED }]);
  await loadWordfenceFeed({ apiKey: KEY, dataDir, fetch, now });
  const cached = await loadWordfenceFeed({ apiKey: KEY, dataDir, fetch, now });
  const [stored] = cached.ok ? /** @type {any[]} */ (cached.feed.index.get('plugin:contact-form-7')) : [];
  assert.equal(cached.ok && cached.feed.cached, true);
  assert.equal(stored.link, 'https://www.wordfence.com/threat-intel/vulnerabilities/id/abc-123');
  assert.equal(stored.copyright[0].license, DEFIANT_LICENSE);
  assert.equal(stored.copyright[1].license, MITRE_LICENSE);
});

/** Wait until a condition holds (the loader reads its files before it fetches). @param {() => boolean} condition */
const until = async (condition) => {
  for (let i = 0; i < 400 && !condition(); i += 1) await new Promise((resolve) => setTimeout(resolve, 5));
};

/** A fetch that answers only when released, and records the signal it was given. */
const held = () => {
  /** @type {(value: any) => void} */
  let release = () => undefined;
  /** @type {{options: any}[]} */
  const calls = [];
  /** @param {string} url @param {any} options */
  const fetch = (url, options) => {
    calls.push({ options });
    return new Promise((resolve) => {
      release = () => resolve(fetchResult(url, options.signal?.aborted ? { status: 0, body: null, error: { code: 'connection_error', message: 'cancelled' } } : { text: FEED }));
      options.signal?.addEventListener('abort', () => release(undefined));
    });
  };
  return { fetch: /** @type {any} */ (fetch), calls, release: () => release(undefined) };
};

test('a cancelled audit stops waiting at once, and the download stops only when no audit waits for it', async () => {
  const dataDir = await tempDir();
  clock = new Date('2026-12-08T10:00:00Z');
  const { fetch, calls, release } = held();
  const cancelled = new AbortController();
  const first = loadWordfenceFeed({ apiKey: KEY, dataDir, fetch, now, signal: cancelled.signal });
  const second = loadWordfenceFeed({ apiKey: KEY, dataDir, fetch, now, signal: new AbortController().signal });
  await until(() => calls.length > 0);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].options.signal instanceof AbortSignal, 'the fetch is given a signal');
  cancelled.abort(new Error('cancelled by the user'));
  await assert.rejects(first, /cancelled by the user/);
  assert.equal(calls[0].options.signal.aborted, false, 'another audit still waits, so the download goes on');
  release();
  const result = await second;
  assert.equal(result.ok, true, 'the other audit gets the feed, not a failure');

  const alone = await tempDir();
  const lone = held();
  const controller = new AbortController();
  const only = loadWordfenceFeed({ apiKey: KEY, dataDir: alone, fetch: lone.fetch, now, signal: controller.signal });
  await until(() => lone.calls.length > 0);
  controller.abort(new Error('stop'));
  await assert.rejects(only, /stop/);
  assert.equal(lone.calls[0].options.signal.aborted, true, 'with no audit left the download is stopped');
  await new Promise((resolve) => setImmediate(resolve));
  const next = held();
  const fresh = loadWordfenceFeed({ apiKey: KEY, dataDir: alone, fetch: next.fetch, now });
  await until(() => next.calls.length > 0);
  next.release();
  assert.equal((await fresh).ok, true, 'a later audit starts a new download');
  assert.equal(await readFile(path.join(alone, 'wordfence', 'wait.json'), 'utf8').catch(() => null), null, 'a cancelled download leaves no wait');
});
