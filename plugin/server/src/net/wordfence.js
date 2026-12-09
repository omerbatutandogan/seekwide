// Wordfence Intelligence's vulnerability feed (security module): downloaded whole with the user's own free API key at
// most once a day, kept in the plugin's data folder, and matched on this machine. Nothing about an audited site is ever
// sent to Wordfence. The key travels only in the Authorization header of the one request to the feed's address.

import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { LIMITS } from '../config.js';
import { log } from '../log.js';
import { clip } from '../util/strings.js';
import { createRecordSplitter } from '../util/json-records.js';
import { safeFetch } from './safe-fetch.js';

/** @import { VersionRange, WordfenceCopyright, WordfenceFeed, WordfenceRecord, WordfenceSoftware } from '../types.js' */
/** @import { SafeFetchOptions } from './safe-fetch.js' */

/**
 * The v3 production feed: the scanner feed has no CVE, CVSS or references, which the findings name. Address and
 * authentication from Wordfence's page on the v3 feed and Wordfence CLI (ARCHITECTURE.md 4.22).
 */
export const WORDFENCE_FEED_URL = 'https://www.wordfence.com/api/intelligence/v3/vulnerabilities/production';
/** A downloaded feed is used for this long, then downloaded again. */
export const FEED_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** How long to wait after a 429 that names no time. */
export const DEFAULT_WAIT_MS = 60 * 60 * 1000;
/** The longest wait a Retry-After is believed for. */
const MAX_WAIT_MS = 7 * 24 * 60 * 60 * 1000;
const CACHE_SCHEMA = 3;
/** How long to wait after a download that a retry soon would not fix (too large, not the feed, no record). */
export const FAILED_WAIT_MS = 24 * 60 * 60 * 1000;
/** A record's page on wordfence.com, built from its id as Wordfence's own links are. */
export const RECORD_PAGE = 'https://www.wordfence.com/threat-intel/vulnerabilities/id/';
/** Copyright notices and licence texts are kept whole up to this length: the licences ask to reproduce them. */
const LICENCE_MAX = 20_000;
const FEED_FILE = 'feed.json';
const WAIT_FILE = 'wait.json';

export const NO_KEY = 'WordPress was found, but no Wordfence Intelligence API key is set, so its version was not compared with the vulnerability feed. ' +
  'The key is free with a wordfence.com account (Account → Integrations); set it as wordfence_api_key in the plugin settings (/plugin → Seekwide → Configure options).';
export const KEY_UNUSABLE = 'The Wordfence API key in the plugin settings cannot be sent in a request header (a space, a line break or a character outside printable ASCII, or more than 256 characters), so the vulnerability feed was not downloaded. Copy the key again into wordfence_api_key.';

/**
 * @typedef {{ok: true, feed: WordfenceFeed} | {ok: false, reason: string}} FeedResult
 */

/**
 * @typedef {Object} FeedOptions
 * @property {string|null} apiKey
 * @property {boolean} [apiKeyUnusable]
 * @property {string} dataDir             The plugin's data folder; the feed is kept in `<dataDir>/wordfence/`.
 * @property {() => Date} [now]
 * @property {typeof safeFetch} [fetch]
 * @property {SafeFetchOptions} [fetchOptions]  Tests pass `allowLoopback` here.
 * @property {string} [endpoint]
 * @property {AbortSignal} [signal]
 */

/** @param {unknown} value @returns {value is Record<string, any>} */
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
/** @param {unknown} value @returns {string|null} */
const text = (value) => (typeof value === 'string' && value.trim() !== '' ? clip(value.trim()) : null);

/** @param {unknown} value @returns {VersionRange|null} */
function rangeOf(value) {
  if (!isObject(value)) return null;
  const { from_version: from, to_version: to, from_inclusive: fromInclusive, to_inclusive: toInclusive } = value;
  if (typeof from !== 'string' || typeof to !== 'string' || from.length > 100 || to.length > 100) return null;
  return { from, from_inclusive: fromInclusive === true, to, to_inclusive: toInclusive === true };
}

/** @param {unknown} value @returns {WordfenceSoftware|null} */
function softwareOf(value) {
  if (!isObject(value) || !['core', 'plugin', 'theme'].includes(value.type) || typeof value.slug !== 'string' || value.slug.length > 200) return null;
  const ranges = Object.values(isObject(value.affected_versions) ? value.affected_versions : {}).map(rangeOf).filter((range) => range !== null);
  const patched = Array.isArray(value.patched_versions) ? value.patched_versions.filter((v) => typeof v === 'string' && v.length <= 100) : [];
  return ranges.length === 0 ? null : { type: value.type, slug: value.slug.toLowerCase(), ranges, patched_versions: patched };
}

/** @param {unknown} value @returns {string|null} The text whole (whitespace collapsed), up to `LICENCE_MAX`. */
const whole = (value) => (typeof value === 'string' && value.trim() !== '' ? clip(value.replace(/\s+/g, ' ').trim(), LICENCE_MAX) : null);

/**
 * Each copyright of a record (`defiant`, `mitre`): its notice, licence text and licence address, which the licences ask
 * to reproduce with any copy of the record.
 * @param {unknown} copyrights
 * @returns {WordfenceCopyright[]}
 */
function copyrightOf(copyrights) {
  if (!isObject(copyrights)) return [];
  return Object.entries(copyrights)
    .filter(([key, value]) => key !== 'message' && isObject(value) && whole(value.notice) !== null)
    .slice(0, 5)
    .map(([key, value]) => ({
      holder: clip(key, 40),
      notice: /** @type {string} */ (whole(value.notice)),
      license: whole(value.license),
      license_url: typeof value.license_url === 'string' && /^https:\/\/\S+$/.test(value.license_url) && value.license_url.length <= 2048 ? value.license_url : null,
    }));
}

/**
 * The part of one record of the feed that the checks use, or null for a record without a usable software entry.
 * @param {unknown} value
 * @returns {WordfenceRecord|null}
 */
export function slimRecord(value) {
  if (!isObject(value) || typeof value.id !== 'string') return null;
  const software = (Array.isArray(value.software) ? value.software : []).map(softwareOf).filter((entry) => entry !== null);
  if (software.length === 0) return null;
  const cvss = isObject(value.cvss)
    ? { score: typeof value.cvss.score === 'number' && Number.isFinite(value.cvss.score) ? value.cvss.score : null, rating: text(value.cvss.rating) }
    : null;
  const cve = typeof value.cve === 'string' && /^CVE-\d{4}-\d{4,}$/.test(value.cve) ? value.cve : null;
  const id = value.id.trim();
  if (id === '' || id.length > 100) return null;
  return {
    id, title: text(value.title) ?? '(untitled)', cve, cvss, informational: value.informational === true,
    link: `${RECORD_PAGE}${encodeURIComponent(id)}`, software, copyright: copyrightOf(value.copyrights),
  };
}

/**
 * Index records by `<type>:<slug>` of each software entry.
 * @param {WordfenceRecord[]} records
 * @returns {Map<string, WordfenceRecord[]>}
 */
export function indexRecords(records) {
  /** @type {Map<string, WordfenceRecord[]>} */
  const index = new Map();
  for (const record of records) {
    for (const key of new Set(record.software.map((software) => `${software.type}:${software.slug}`))) {
      const list = index.get(key);
      if (list) list.push(record);
      else index.set(key, [record]);
    }
  }
  return index;
}

/**
 * Seconds or an HTTP date, as milliseconds from `now`; null when absent or unreadable.
 * @param {string|undefined} value
 * @param {Date} now
 * @returns {number|null}
 */
export function retryAfterMs(value, now) {
  if (value === undefined || value.trim() === '') return null;
  const trimmed = value.trim();
  const ms = /^\d+$/.test(trimmed) ? Number(trimmed) * 1000 : Date.parse(trimmed) - now.getTime();
  return Number.isFinite(ms) ? Math.min(Math.max(ms, 0), MAX_WAIT_MS) : null;
}

/** @param {string} file @returns {Promise<unknown>} The parsed file, or undefined when it is missing or not JSON. */
async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return undefined;
  }
}

/** Write a file whole or not at all, private to the user. @param {string} dir @param {string} name @param {string} content */
async function writePrivate(dir, name, content) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const temp = path.join(dir, `${name}.${randomBytes(6).toString('hex')}.tmp`);
  try {
    await writeFile(temp, content, { mode: 0o600 });
    await rename(temp, path.join(dir, name));
  } catch (error) {
    await unlink(temp).catch(() => undefined);
    throw error;
  }
}

/**
 * The stored copy, when it is one this plugin wrote and younger than `FEED_MAX_AGE_MS`.
 * @param {string} dir
 * @param {Date} now
 * @returns {Promise<WordfenceFeed|null>}
 */
async function freshCopy(dir, now) {
  const stored = await readJson(path.join(dir, FEED_FILE));
  if (!isObject(stored) || stored.schema !== CACHE_SCHEMA || typeof stored.downloaded_at !== 'string' || !Array.isArray(stored.records)) return null;
  const age = now.getTime() - Date.parse(stored.downloaded_at);
  if (!Number.isFinite(age) || age < 0 || age >= FEED_MAX_AGE_MS) return null;
  // The copy is re-read through the same filter as the download, so a damaged file cannot give the checks another shape.
  // Copyrights are kept once in `copyrights` and named by index, so the copy holds each licence once.
  const table = Array.isArray(stored.copyrights) ? stored.copyrights : [];
  const intern = interner();
  const records = stored.records
    .map((value) => slimStored(isObject(value) && Array.isArray(value.copyright)
      ? { ...value, copyright: value.copyright.map((i) => (Number.isInteger(i) ? table[i] : null)) } : value))
    .filter((record) => record !== null)
    .map((record) => intern(/** @type {WordfenceRecord} */ (record)));
  const unread = Number.isInteger(stored.unread) && stored.unread >= 0 ? stored.unread : 0;
  return { downloaded_at: stored.downloaded_at, cached: true, unread, index: indexRecords(records) };
}

/** @param {unknown} value @returns {WordfenceRecord|null} A stored record, re-checked. */
function slimStored(value) {
  if (!isObject(value)) return null;
  const software = Array.isArray(value.software)
    ? value.software.map((entry) => (isObject(entry) ? {
      ...entry,
      affected_versions: Object.fromEntries((Array.isArray(entry.ranges) ? entry.ranges : []).map((range, i) => [String(i), isObject(range)
        ? { from_version: range.from, from_inclusive: range.from_inclusive, to_version: range.to, to_inclusive: range.to_inclusive } : null])),
    } : null))
    : [];
  const copyrights = Object.fromEntries((Array.isArray(value.copyright) ? value.copyright : [])
    .filter(isObject).map((entry, i) => [typeof entry.holder === 'string' ? entry.holder : String(i), entry]));
  return slimRecord({ ...value, software, copyrights });
}

/**
 * Records that share their copyrights' text share the objects too, so a licence repeated in every record of the feed is
 * held once.
 * @returns {(record: WordfenceRecord) => WordfenceRecord}
 */
function interner() {
  /** @type {Map<string, WordfenceCopyright>} */
  const seen = new Map();
  return (record) => {
    record.copyright = record.copyright.map((entry) => {
      const key = JSON.stringify([entry.holder, entry.notice, entry.license, entry.license_url]);
      const known = seen.get(key);
      if (known) return known;
      seen.set(key, entry);
      return entry;
    });
    return record;
  };
}

/**
 * The copy as it is written: each distinct copyright once, named by index in the records.
 * @param {string} downloadedAt
 * @param {WordfenceRecord[]} records
 * @param {number} unread
 */
function copyOf(downloadedAt, records, unread) {
  /** @type {Map<WordfenceCopyright, number>} */
  const indexes = new Map();
  const stored = records.map((record) => ({
    ...record,
    copyright: record.copyright.map((entry) => {
      if (!indexes.has(entry)) indexes.set(entry, indexes.size);
      return indexes.get(entry);
    }),
  }));
  return JSON.stringify({ schema: CACHE_SCHEMA, downloaded_at: downloadedAt, unread, copyrights: [...indexes.keys()], records: stored });
}

/**
 * Feed loads under way, by data folder, so two audits at once download once. The download stops only when every audit
 * waiting for it was cancelled.
 * @type {Map<string, {promise: Promise<FeedResult>, controller: AbortController, waiting: number}>}
 */
const pending = new Map();

/**
 * Wait for a shared load; a cancelled caller stops waiting at once, and the last one to leave stops the download.
 * @param {string} dir
 * @param {{promise: Promise<FeedResult>, controller: AbortController, waiting: number}} entry
 * @param {AbortSignal|undefined} signal
 * @returns {Promise<FeedResult>}
 */
function join(dir, entry, signal) {
  entry.waiting += 1;
  const leave = () => {
    entry.waiting -= 1;
    if (entry.waiting > 0) return;
    entry.controller.abort();
    if (pending.get(dir) === entry) pending.delete(dir);
  };
  if (!signal) return entry.promise;
  if (signal.aborted) {
    leave();
    return Promise.reject(signal.reason);
  }
  return new Promise((resolve) => {
    const onAbort = () => {
      leave();
      resolve(Promise.reject(signal.reason));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    entry.promise.then((result) => {
      signal.removeEventListener('abort', onAbort);
      resolve(result);
    });
  });
}

/**
 * Wordfence Intelligence's feed for an audit.
 *
 * Guarantees: without a usable key nothing is read or sent. A copy younger than 24 hours in
 * `<dataDir>/wordfence/feed.json` is used as it is. Otherwise one GET goes to `endpoint` through `safeFetch`, with the key
 * only in its `Authorization: Bearer` header and no redirect followed; the request names nothing of any audited site.
 * A failed download (a refused key, 429, a server error, a timeout, a body that is not the feed) returns a reason and is
 * never retried: after a 429 or 503 nothing is sent again before its Retry-After (an hour when a 429 names none), which
 * is kept in `wait.json`. The copy keeps only the fields the checks use, never the key, and is written whole (0600 in a
 * 0700 folder). Never throws but when `signal` fired. The download stops only when every audit waiting for it was
 * cancelled, so a cancelled audit never turns another audit's download into a failure.
 * @param {FeedOptions} options
 * @returns {Promise<FeedResult>}
 */
export function loadWordfenceFeed(options) {
  if (options.apiKeyUnusable) return Promise.resolve({ ok: false, reason: KEY_UNUSABLE });
  if (!options.apiKey) return Promise.resolve({ ok: false, reason: NO_KEY });
  const dir = path.join(options.dataDir, 'wordfence');
  let entry = pending.get(dir);
  if (!entry) {
    const controller = new AbortController();
    const created = { controller, waiting: 0, promise: Promise.resolve(/** @type {FeedResult} */ ({ ok: false, reason: '' })) };
    created.promise = load(dir, { ...options, signal: controller.signal })
      .catch((error) => {
        log.error('wordfence feed load failed', { message: error instanceof Error ? error.message : String(error) });
        return /** @type {FeedResult} */ ({ ok: false, reason: FAILED });
      })
      .finally(() => {
        if (pending.get(dir) === created) pending.delete(dir);
      });
    pending.set(dir, created);
    entry = created;
  }
  return join(dir, entry, options.signal);
}

const FAILED = 'The Wordfence vulnerability feed could not be loaded because of an internal error. The WordPress checks were skipped; the rest of the audit is not affected.';

/**
 * @param {string} dir
 * @param {FeedOptions} options
 * @returns {Promise<FeedResult>}
 */
async function load(dir, options) {
  const { now = () => new Date(), fetch = safeFetch, fetchOptions = {}, endpoint = WORDFENCE_FEED_URL, signal } = options;
  const copy = await freshCopy(dir, now());
  if (copy !== null) return { ok: true, feed: copy };
  const wait = await readJson(path.join(dir, WAIT_FILE));
  const until = isObject(wait) && typeof wait.until === 'string' ? Date.parse(wait.until) : NaN;
  if (Number.isFinite(until) && until > now().getTime()) {
    const after = isObject(wait) && typeof wait.why === 'string' ? `The last download of the Wordfence feed failed (${clip(wait.why)}), so it` : 'Wordfence asked to wait: the feed';
    return { ok: false, reason: `${after} is not downloaded again before ${new Date(until).toISOString()}; nothing was sent. The WordPress checks were skipped.` };
  }
  /** @param {string} why @returns {FeedResult} */
  const fail = (why) => ({ ok: false, reason: `The Wordfence vulnerability feed could not be downloaded: ${why}. The WordPress checks were skipped; the rest of the audit is not affected.` });
  if (signal?.aborted) return fail('the audit was cancelled');
  // The feed is read record by record as it arrives; neither the body nor its text is ever held whole.
  /** @type {WordfenceRecord[]} */
  const records = [];
  const intern = interner();
  let unparsed = 0;
  const splitter = createRecordSplitter({
    maxRecordBytes: LIMITS.wordfenceRecordMaxBytes,
    onRecord(bytes) {
      /** @type {unknown} */
      let value;
      try {
        value = JSON.parse(bytes.toString('utf8'));
      } catch {
        // One unreadable record is left out and counted; it does not cost the rest of the feed.
        unparsed += 1;
        return;
      }
      const record = slimRecord(value);
      if (record !== null) records.push(intern(record));
    },
  });
  const STOP = new Error('not the feed');
  const result = await fetch(endpoint, {
    ...fetchOptions, method: 'GET', bearer: /** @type {string} */ (options.apiKey), headers: { accept: 'application/json' },
    maxRedirects: 0, timeoutMs: LIMITS.wordfenceTimeoutMs, maxBytes: LIMITS.wordfenceFeedMaxBytes, ...(signal ? { signal } : {}),
    onChunk(chunk, status) {
      if (status !== 200) return;
      splitter.write(chunk);
      if (splitter.error !== null) throw STOP;
    },
  });
  if (signal?.aborted) return fail('the audit was cancelled');
  /** A failure a retry soon would not fix: no download for 24 hours. @param {string} why @returns {Promise<FeedResult>} */
  const failFor = async (why) => {
    const waitUntil = new Date(now().getTime() + FAILED_WAIT_MS).toISOString();
    await writePrivate(dir, WAIT_FILE, JSON.stringify({ until: waitUntil, why }))
      .catch((error) => log.error('wordfence wait file not written', { message: error instanceof Error ? error.message : String(error) }));
    return fail(`${why}; it is not downloaded again before ${waitUntil}`);
  };
  if (result.status === 200 || result.error?.code === 'body_error') {
    if (splitter.error === 'not_object' || splitter.error === 'malformed') return failFor('the answer was not the feed');
  }
  if (result.error !== null) return fail(result.error.code === 'timeout' ? 'no complete answer in time' : `a network error (${result.error.code})`);
  if (result.status === 429 || result.status === 503) {
    const ms = retryAfterMs(result.headers['retry-after'], now()) ?? (result.status === 429 ? DEFAULT_WAIT_MS : null);
    if (ms !== null) {
      const waitUntil = new Date(now().getTime() + ms).toISOString();
      await writePrivate(dir, WAIT_FILE, JSON.stringify({ until: waitUntil })).catch((error) => log.error('wordfence wait file not written', { message: error instanceof Error ? error.message : String(error) }));
      return fail(`Wordfence answered ${result.status} and asked to wait until ${waitUntil}; nothing is sent before then`);
    }
  }
  if (result.status === 401 || result.status === 403) return fail(`Wordfence refused the API key (HTTP ${result.status}); check wordfence_api_key in the plugin settings`);
  if (result.status !== 200) return fail(`Wordfence answered HTTP ${result.status}`);
  if (result.truncated) return failFor(`the feed is larger than ${LIMITS.wordfenceFeedMaxBytes / 1024 / 1024 / 1024} GiB, the most this plugin reads`);
  splitter.end();
  // A stream that ended inside the object is never used as a partial feed.
  if (splitter.error === 'truncated') return fail('the answer ended before the feed was complete');
  if (splitter.error !== null) return failFor('the answer was not the feed');
  if (records.length === 0) return failFor('the answer held no vulnerability record');
  const unread = splitter.stats.skipped + unparsed;
  if (unread > 0) log.error('wordfence records left out', { too_large: splitter.stats.skipped, not_json: unparsed });
  const downloadedAt = now().toISOString();
  await writePrivate(dir, FEED_FILE, copyOf(downloadedAt, records, unread))
    .catch((error) => log.error('wordfence feed copy not written', { message: error instanceof Error ? error.message : String(error) }));
  return { ok: true, feed: { downloaded_at: downloadedAt, cached: false, unread, index: indexRecords(records) } };
}
