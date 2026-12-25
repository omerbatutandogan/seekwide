import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, stat, writeFile, mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

import { LIMITS } from '../../plugin/server/src/config.js';
import {
  DEFAULT_WAIT_MS, FAILED_WAIT_MS, KEY_UNUSABLE, NO_KEY, WORDFENCE_FEED_URL, indexRecords, loadWordfenceFeed, retryAfterMs, slimRecord,
} from '../../plugin/server/src/net/wordfence.js';
import { fetchResult } from './fake-fetch.js';

/**
 * A fake safeFetch answer that streams its body to `onChunk` in small pieces, as safeFetch does, keeping nothing.
 * @param {string} url @param {any} options @param {Partial<import('../../plugin/server/src/types.js').FetchResult> & {text?: string}} answer
 */
export function streamed(url, options, answer, size = 7) {
  const result = fetchResult(url, answer);
  if (!options?.onChunk || result.body === null || result.error !== null) return result;
  const body = result.body;
  let passed = 0;
  try {
    for (let at = 0; at < body.length; at += size) {
      options.onChunk(body.subarray(at, at + size), result.status);
      passed = Math.min(body.length, at + size);
    }
  } catch (error) {
    return { ...result, status: 0, headers: {}, body: null, bytes: 0, error: { code: 'body_error', message: String(error) } };
  }
  return { ...result, body: Buffer.alloc(0), bytes: passed };
}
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
    return streamed(url, options, answers[calls.length - 1] ?? { status: 500, body: null });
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
    [{ text: 'not json' }, /the answer was not the feed/],
    [{ text: '{"a": {"id": oops}}' }, /no vulnerability record/],
    [{ text: '{"x": {"id": "x", "software": []}}' }, /no vulnerability record/],
    [{ text: '{', truncated: true }, /the feed is larger than 1 GiB, the most this plugin reads; it is not downloaded again before/],
    [{ text: '{"a": {"id": "a", "software": []}' }, /ended before the feed was complete/],
    [{ text: '[1, 2]' }, /not the feed/],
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
      release = () => resolve(streamed(url, options, options.signal?.aborted ? { status: 0, body: null, error: { code: 'connection_error', message: 'cancelled' } } : { text: FEED }));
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

test('a feed of many records in small chunks is read record by record, and the copy holds each licence once', async () => {
  const dataDir = await tempDir();
  clock = new Date('2026-12-08T10:00:00Z');
  const many = Object.fromEntries(Array.from({ length: 2000 }, (_, i) => [`r-${i}`, { ...RECORD, id: `r-${i}`, title: `Record ${i} — ünïcödé` }]));
  const text = JSON.stringify(many);
  /** @type {{url: string, options: any}[]} */
  const calls = [];
  const fetch = /** @type {any} */ (async (/** @type {string} */ url, /** @type {any} */ options) => {
    calls.push({ url, options });
    return streamed(url, options, { text }, 61);
  });
  const result = await loadWordfenceFeed({ apiKey: KEY, dataDir, fetch, now });
  assert.equal(result.ok, true);
  const records = result.ok ? result.feed.index.get('plugin:contact-form-7') ?? [] : [];
  assert.equal(records.length, 2000);
  assert.equal(records[1999].title, 'Record 1999 — ünïcödé');
  assert.equal(records[0].copyright[0], records[1999].copyright[0], 'one copyright object shared by every record');
  assert.equal(typeof calls[0].options.onChunk, 'function', 'the body is streamed');
  const copy = await readFile(path.join(dataDir, 'wordfence', 'feed.json'), 'utf8');
  assert.equal(copy.split(DEFIANT_LICENSE).length, 2, 'the licence is written once');
  assert.ok(copy.length < text.length / 4, `the copy (${copy.length} bytes) is far smaller than the feed (${text.length})`);
  const cached = await loadWordfenceFeed({ apiKey: KEY, dataDir, fetch, now });
  assert.equal(calls.length, 1);
  const again = cached.ok ? cached.feed.index.get('plugin:contact-form-7') ?? [] : [];
  assert.equal(again.length, 2000);
  assert.equal(again[0].copyright[1].license, MITRE_LICENSE);
});

test('a download that a retry soon would not fix is not repeated for 24 hours; nothing is sent meanwhile', async () => {
  for (const answer of [{ text: '{', truncated: true }, { text: '<html>' }, { text: '{"x": {"id": "x", "software": []}}' }]) {
    const dataDir = await tempDir();
    clock = new Date('2026-12-08T10:00:00Z');
    const { fetch, calls } = scripted([answer, { text: FEED }]);
    const failed = await loadWordfenceFeed({ apiKey: KEY, dataDir, fetch, now });
    assert.equal(failed.ok, false);
    const wait = JSON.parse(await readFile(path.join(dataDir, 'wordfence', 'wait.json'), 'utf8'));
    assert.equal(Date.parse(wait.until) - clock.getTime(), FAILED_WAIT_MS);
    clock = new Date('2026-12-09T09:00:00Z');
    const waiting = await loadWordfenceFeed({ apiKey: KEY, dataDir, fetch, now });
    assert.match(!waiting.ok ? waiting.reason : '', /The last download of the Wordfence feed failed \(.+\), so it is not downloaded again before 2026-12-09T10:00:00.000Z; nothing was sent/);
    assert.equal(calls.length, 1, 'no second download within 24 hours');
    clock = new Date('2026-12-09T10:00:01Z');
    assert.equal((await loadWordfenceFeed({ apiKey: KEY, dataDir, fetch, now })).ok, true);
    assert.equal(calls.length, 2);
  }
  const dataDir = await tempDir();
  const { fetch } = scripted([{ text: '{"a": {"id": "a",' }]);
  await loadWordfenceFeed({ apiKey: KEY, dataDir, fetch, now });
  assert.equal(await readFile(path.join(dataDir, 'wordfence', 'wait.json'), 'utf8').catch(() => null), null, 'a cut transfer can be retried at the next audit');
});

test('a record that is not JSON is left out and counted; the rest of the feed is used', async () => {
  const text = `{"bad": {"id": oops}, ${JSON.stringify(RECORD.id)}: ${JSON.stringify(RECORD)}}`;
  const { fetch } = scripted([{ text }]);
  const dir = await tempDir();
  const result = await loadWordfenceFeed({ apiKey: KEY, dataDir: dir, fetch, now });
  assert.equal(result.ok, true);
  assert.equal(result.ok ? result.feed.unread : -1, 1);
  assert.ok(result.ok && result.feed.index.size > 0);
  const again = await loadWordfenceFeed({ apiKey: KEY, dataDir: dir, fetch, now });
  assert.equal(again.ok ? again.feed.cached && again.feed.unread : -1, 1, 'the kept copy remembers how many records were left out');
});

/** The software entry of `RECORD` with a change. @param {object} change */
const software = (change) => ({ ...RECORD, software: [{ ...RECORD.software[0], ...change }] });

test('a record whose values do not have the feed\'s types is skipped, or loses only the part that is wrong', () => {
  const range = { from_version: '*', from_inclusive: true, to_version: '2.0', to_inclusive: true };
  const long = 'x'.repeat(10_000);
  for (const [name, record] of Object.entries({
    'no record at all': null, 'an id that is no text': { ...RECORD, id: 5 }, 'a blank id': { ...RECORD, id: ' ' }, 'an id that is too long': { ...RECORD, id: long },
    'software that is no list': { ...RECORD, software: { 0: RECORD.software[0] } }, 'a software entry that is text': { ...RECORD, software: ['contact-form-7'] },
    'an unknown type': software({ type: 'server' }), 'a slug that is no text': software({ slug: 5 }), 'a slug that is too long': software({ slug: long }),
    'versions that are text': software({ affected_versions: '* - 5.8.3' }), 'a range that is text': software({ affected_versions: { a: '* - 5.8.3' } }),
    'a version that is a number': software({ affected_versions: { a: { ...range, to_version: 2 } } }), 'a version that is too long': software({ affected_versions: { a: { ...range, from_version: long } } }),
  })) assert.equal(slimRecord(record), null, name);

  const kept = slimRecord({
    ...software({ slug: 'Contact-Form-7', affected_versions: { a: { ...range, from_inclusive: 'yes', to_inclusive: 'yes' }, b: null }, patched_versions: ['2.1', 5, long] }), title: ' ', cve: 'CVE-1', cvss: { score: '9.8', rating: 5 },
    copyrights: { defiant: { notice: ' A\n  B ', license: 5, license_url: 'http://example.test/' }, mitre: { notice: '' }, other: 'text' },
  });
  assert.deepEqual([kept?.title, kept?.cve, kept?.cvss], ['(untitled)', null, { score: null, rating: null }]);
  // An end of a range that is not clearly included is not included: a version is never called vulnerable on a guess.
  assert.deepEqual(kept?.software, [{ type: 'plugin', slug: 'contact-form-7', ranges: [{ from: '*', from_inclusive: false, to: '2.0', to_inclusive: false }], patched_versions: ['2.1'] }]);
  assert.deepEqual(kept?.copyright, [{ holder: 'defiant', notice: 'A B', license: null, license_url: null }]);
  const bare = slimRecord({ ...software({ patched_versions: '5.8.4' }), cvss: '9.8', copyrights: null });
  assert.deepEqual([bare?.cvss, bare?.copyright, bare?.software[0].patched_versions], [null, [], []]);
});

/** A data folder that holds this feed copy. @param {object} copy */
const withCopy = async (copy) => {
  const dataDir = await tempDir();
  await mkdir(path.join(dataDir, 'wordfence'));
  await writeFile(path.join(dataDir, 'wordfence', 'feed.json'), JSON.stringify(copy));
  return dataDir;
};

test('a copy with damaged parts is read through the filter of the download, and one without a usable date is replaced', async () => {
  clock = new Date('2026-12-08T10:00:00Z');
  const downloading = await tempDir();
  await loadWordfenceFeed({ apiKey: KEY, dataDir: downloading, fetch: scripted([{ text: FEED }]).fetch, now });
  const copy = JSON.parse(await readFile(path.join(downloading, 'wordfence', 'feed.json'), 'utf8'));
  const [record] = copy.records;
  const [entry] = record.software;
  const none = scripted([]);
  const damaged = [null, 'text', { ...record, software: 'text' }, { ...record, software: ['text'] }, { ...record, software: [{ ...entry, ranges: 'text' }] }, { ...record, software: [{ ...entry, ranges: ['text'] }] }];
  const read = await loadWordfenceFeed({ apiKey: KEY, dataDir: await withCopy({ ...copy, unread: 'many', records: [...damaged, { ...record, copyright: ['text', 99, 0] }, { ...record, copyright: 'text' }] }), fetch: none.fetch, now });
  const kept = read.ok ? read.feed.index.get('plugin:contact-form-7') ?? [] : [];
  assert.deepEqual(kept.map((each) => each.copyright.map((one) => one.holder)), [['defiant'], []]);
  assert.equal(read.ok && read.feed.unread, 0);
  const bare = await loadWordfenceFeed({ apiKey: KEY, dataDir: await withCopy({ ...copy, copyrights: 'text' }), fetch: none.fetch, now });
  assert.deepEqual(bare.ok && bare.feed.index.get('plugin:contact-form-7')?.[0].copyright, []);
  assert.equal(none.calls.length, 0);

  for (const change of [{ downloaded_at: 'today' }, { downloaded_at: [copy.downloaded_at] }, { downloaded_at: '2026-12-08T10:00:01Z' }, { records: 'text' }]) {
    const again = scripted([{ text: FEED }]);
    const result = await loadWordfenceFeed({ apiKey: KEY, dataDir: await withCopy({ ...copy, ...change }), fetch: again.fetch, now });
    assert.deepEqual([result.ok && result.feed.cached, again.calls.length], [false, 1], JSON.stringify(change));
  }
});

test('an audit cancelled before the download sends nothing', async () => {
  const cancelled = scripted([{ text: FEED }]);
  const later = scripted([{ text: FEED }]);
  const dataDir = await tempDir();
  await assert.rejects(loadWordfenceFeed({ apiKey: KEY, dataDir, fetch: cancelled.fetch, now, signal: AbortSignal.abort(new Error('cancelled by the user')) }), /cancelled by the user/);
  // The later audit takes the same steps: by the time it has the feed, the cancelled one would have sent its request.
  assert.equal((await loadWordfenceFeed({ apiKey: KEY, dataDir, fetch: later.fetch, now })).ok, true);
  assert.deepEqual([cancelled.calls.length, later.calls.length], [0, 1], 'only the later audit asked');
});

test('a server error that names no time can be tried at the next audit, a 503 that names one cannot', async () => {
  clock = new Date('2026-12-08T10:00:00Z');
  for (const [headers, reason, sent] of /** @type {[Record<string, string>, RegExp, number][]} */ ([[{}, /answered HTTP 503/, 2], [{ 'retry-after': ' ' }, /answered HTTP 503/, 2], [{ 'retry-after': '60' }, /asked to wait until 2026-12-08T10:01:00.000Z/, 1]])) {
    const dataDir = await tempDir();
    const { fetch, calls } = scripted([{ status: 503, headers, text: '' }, { text: FEED }]);
    const first = await loadWordfenceFeed({ apiKey: KEY, dataDir, fetch, now });
    assert.match(!first.ok ? first.reason : '', reason, JSON.stringify(headers));
    await loadWordfenceFeed({ apiKey: KEY, dataDir, fetch, now });
    assert.equal(calls.length, sent, JSON.stringify(headers));
  }
});

test('a network error is named by its code, and an answer that goes on after the feed is not the feed', async () => {
  for (const [answer, reason] of /** @type {[any, RegExp][]} */ ([[{ status: 0, body: null, error: { code: 'connection_error', message: 'secret host' } }, /a network error \(connection_error\)/], [{ text: `${FEED} and a secret` }, /the answer was not the feed/]])) {
    const result = await loadWordfenceFeed({ apiKey: KEY, dataDir: await tempDir(), fetch: scripted([answer]).fetch, now });
    assert.match(!result.ok ? result.reason : '', reason);
    assert.ok(!JSON.stringify(result).includes('secret'), String(reason));
  }
});

test('a feed that cannot be stored is still used, and nothing half-written stays', async () => {
  clock = new Date('2026-12-08T10:00:00Z');
  const dataDir = await tempDir();
  await mkdir(path.join(dataDir, 'wordfence', 'feed.json'), { recursive: true });
  const result = await loadWordfenceFeed({ apiKey: KEY, dataDir, fetch: scripted([{ text: FEED }]).fetch, now });
  assert.equal(result.ok && result.feed.index.size, 1);
  assert.deepEqual(await readdir(path.join(dataDir, 'wordfence')), ['feed.json']);
});
