// Sitemap loading: urlset and sitemapindex files, RSS and Atom feeds and text files, plain or gzip-compressed.

import zlib from 'node:zlib';

import { LIMITS } from '../config.js';
import { isInternalUrl, normalizeUrl } from '../util/url.js';
import { followRedirects, nextTurn } from './polite.js';
import { safeFetch } from './safe-fetch.js';
import { ADDRESSES_PER_TURN, scanSitemap, scanTextSitemap } from './sitemap-scan.js';

/** @import { FetchResult, SitemapFile, SitemapSummary } from '../types.js' */

/**
 * The sitemap protocol caps an uncompressed file at 50 MB; a compressed file
 * that unpacks to more is not read. Unpacking costs that much memory at most;
 * the scanner's limits on nesting and on `loc` values keep the rest bounded.
 */
const MAX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;
/** At most this many sitemap files are listed in the summary, read or not; an index can name thousands. */
const MAX_LISTED_FILES = 100;
const ACCEPT = 'application/xml,text/xml;q=0.9,*/*;q=0.5';
const EXTERNAL_ERROR = 'On another host; not read';
const DISALLOWED_ERROR = 'robots.txt does not allow this request or could not be read; not read';
/** Statuses with which a site refuses the crawler rather than says a file is missing (`isRefusedSitemap` in checks/page-helpers.js). */
const GUESS_REFUSALS = new Set([401, 403, 429]);

/**
 * @param {number} value
 * @param {string} name
 */
function checkLimit(value, name) {
  if (!Number.isInteger(value) || value < 1) throw new TypeError(`loadSitemaps ${name} must be a positive integer`);
}

/**
 * Turn a fetched body into text, gunzipping it when it starts with the gzip magic bytes.
 * @param {Buffer} body
 * @returns {{text: string} | {error: string}}
 */
function bodyText(body) {
  let data = body;
  if (data.length >= 2 && data[0] === 0x1f && data[1] === 0x8b) {
    try {
      data = zlib.gunzipSync(data, { maxOutputLength: MAX_UNCOMPRESSED_BYTES });
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ERR_BUFFER_TOO_LARGE') return { error: 'gzip data could not be decompressed' };
      return { error: `the file unpacks to more than ${MAX_UNCOMPRESSED_BYTES / (1024 * 1024)} MB` };
    }
  }
  return { text: data.toString('utf8').replace(/^﻿/, '') };
}

/**
 * What the body of a sitemap response holds, with the error as the summary words it.
 * @param {Buffer} body
 * @param {boolean} mayBeText  Read it as a text sitemap when it is no XML one.
 * @param {boolean} partial  The download was cut.
 * @returns {Promise<import('./sitemap-scan.js').ScanResult>}
 */
async function scanBody(body, mayBeText, partial) {
  const decoded = bodyText(body);
  if ('error' in decoded) return { type: null, locs: [], error: decoded.error };
  const xml = scanSitemap(decoded.text, { partial });
  const asText = mayBeText && xml.type === null;
  const scan = asText ? await scanTextSitemap(decoded.text, { partial }) : xml;
  return { ...scan, error: scan.error && `not a valid ${asText ? 'text' : 'XML'} sitemap: ${scan.error}` };
}

/**
 * @typedef {{kind: 'response', result: FetchResult} | {kind: 'external'} | {kind: 'disallowed'} | {kind: 'failed', status: number, error: string}} Fetched
 */

/**
 * Request one sitemap URL, following redirects only while they stay on the site
 * and robots.txt allows them. The first URL must already be allowed.
 * Every hop is a separate request through `fetch`, so a caller's pacing applies to each.
 * @param {string} url
 * @param {(url: string) => boolean} onSite
 * @param {(url: string) => Promise<boolean>} allowed
 * @param {(url: string) => Promise<FetchResult>} request
 * @returns {Promise<Fetched>}
 */
async function fetchOnSite(url, onSite, allowed, request) {
  /** @type {import('./polite.js').RedirectOutcome<Fetched>} */
  const chain = await followRedirects(url, {
    maxHops: LIMITS.maxRedirects,
    request,
    before: async (target, hop) => {
      if (hop === 0) return undefined;
      if (!onSite(target)) return { kind: 'external' };
      return (await allowed(target)) ? undefined : { kind: 'disallowed' };
    },
  });
  if (chain.kind === 'stopped') return chain.value;
  if (chain.kind === 'response') return { kind: 'response', result: chain.result };
  if (chain.kind === 'unsent') throw new TypeError('loadSitemaps: every sitemap request is sent');
  const errors = {
    invalid: 'redirect without a valid http(s) Location',
    loop: 'redirect_loop: the redirects go round in a circle',
    too_many: `too_many_redirects: more than ${LIMITS.maxRedirects} redirects`,
  };
  return { kind: 'failed', status: chain.result.status, error: errors[chain.kind] };
}

/**
 * Load XML sitemaps breadth-first, following sitemap indexes.
 *
 * Guarantees:
 * - only sitemaps on the audited site (`siteHost`, when given) are requested; a
 *   sitemap on another host, listed or reached by a redirect, is a file of type
 *   'external' that was not read;
 * - `isAllowed` is asked before every request (listed files, index children, the
 *   guess and every redirect hop); a file it refuses, or whose redirect leads to
 *   a URL it refuses, is a file of type 'disallowed' that was not read. A file
 *   refused before any request does not count toward `maxFiles`; one whose
 *   redirect was refused was requested, so it does count;
 * - at most `maxFiles` files are read and at most `maxUrls` page URLs returned,
 *   normalized and de-duplicated in file order; `truncated` is true when a limit
 *   (or a body cut at the fetch size limit) left URLs out;
 * - a file with an `&` that XML does not allow is of type 'invalid' and its
 *   `error` names the line, but its page URLs or children are used all the same;
 * - with `probe: true` the single URL is a guess: it counts only when it answers
 *   200 with a document that is a sitemap (one of type 'invalid' for such an `&`
 *   is), otherwise there are no files;
 *   a guess that was not read (refused itself, redirecting to a refused URL,
 *   or redirecting to another host) gives `loaded: false` and one 'disallowed'
 *   or 'external' file for the guess URL; so does a guess the site refused to
 *   give the crawler (401, 403 or 429, since rule set 0.2.6), with one
 *   'unreachable' file that carries the status;
 * - otherwise `loaded` is true: the sitemaps were looked for.
 *
 * @param {string[]} sitemapUrls
 * @param {{fetch?: typeof safeFetch, fetchOptions?: Parameters<typeof safeFetch>[1], maxFiles?: number, maxUrls?: number,
 *          probe?: boolean, siteHost?: string, includeSubdomains?: boolean,
 *          isAllowed?: (url: string) => boolean | Promise<boolean>}} [options]
 * @returns {Promise<SitemapSummary>}
 */
export async function loadSitemaps(sitemapUrls, options = {}) {
  if (!Array.isArray(sitemapUrls)) throw new TypeError('loadSitemaps needs an array of URLs');
  const {
    fetch = safeFetch, fetchOptions = {}, maxFiles = LIMITS.maxSitemapFiles, maxUrls = LIMITS.maxSitemapUrls,
    probe = false, siteHost, includeSubdomains = false, isAllowed = () => true,
  } = options;
  checkLimit(maxFiles, 'maxFiles');
  checkLimit(maxUrls, 'maxUrls');
  /** @param {string} url */
  const onSite = (url) => siteHost === undefined || isInternalUrl(url, siteHost, includeSubdomains);
  /** @param {string} url */
  const allowed = async (url) => {
    // Nothing is requested for a file that robots.txt disallows, and without a request there is no pause: let other work run before each.
    await nextTurn();
    return (await isAllowed(url)) === true;
  };
  /** @param {string} url */
  const request = (url) => fetch(url, { ...fetchOptions, method: 'GET', maxRedirects: 0, headers: { ...fetchOptions.headers, accept: ACCEPT } });
  const none = () => ({ loaded: true, files: [], urls: [], truncated: false });

  /** @type {SitemapSummary} */
  const summary = none();
  const pageSeen = new Set();
  const fileSeen = new Set();
  let read = 0;
  /** @type {string[]} */
  const queue = [];
  for (const raw of sitemapUrls) {
    const url = normalizeUrl(raw);
    if (url !== null && !fileSeen.has(url)) {
      fileSeen.add(url);
      queue.push(url);
    }
  }

  // An index into the queue instead of shift(): an index can name tens of thousands of files.
  let next = 0;
  while (next < queue.length) {
    const url = /** @type {string} */ (queue[next]);
    if (summary.files.length >= MAX_LISTED_FILES) {
      summary.truncated = true;
      break;
    }
    if (!onSite(url)) {
      next += 1;
      summary.files.push({ url, status: 0, type: 'external', count: 0, error: EXTERNAL_ERROR });
      continue;
    }
    if (read >= maxFiles || summary.urls.length >= maxUrls) {
      summary.truncated = true;
      break;
    }
    next += 1;
    const isGuess = probe && read === 0;
    /** @type {SitemapFile} */
    const file = { url, status: 0, type: 'unreachable', count: 0, error: null };
    const notRead = () => ({ loaded: false, files: [{ ...file, type: /** @type {const} */ ('disallowed'), error: DISALLOWED_ERROR }], urls: [], truncated: false });
    if (!(await allowed(url))) {
      if (isGuess) return notRead();
      summary.files.push({ ...file, type: 'disallowed', error: DISALLOWED_ERROR });
      continue;
    }
    read += 1;
    const fetched = await fetchOnSite(url, onSite, allowed, request);

    if (fetched.kind === 'disallowed') {
      if (isGuess) return notRead();
      summary.files.push({ ...file, type: 'disallowed', error: DISALLOWED_ERROR });
      continue;
    }
    if (fetched.kind === 'external') {
      // A guess that leads off the site was not read, so nothing is known about a sitemap.
      if (isGuess) return { loaded: false, files: [{ ...file, type: 'external', error: EXTERNAL_ERROR }], urls: [], truncated: false };
      summary.files.push({ ...file, type: 'external', error: EXTERNAL_ERROR });
      continue;
    }
    if (fetched.kind === 'failed') {
      if (isGuess) return none();
      summary.files.push({ ...file, status: fetched.status, error: fetched.error });
      continue;
    }
    const { result } = fetched;
    file.status = result.status;
    if (result.error !== null || result.status !== 200) {
      // A refusal says nothing about whether the file exists: the guess was not read.
      if (isGuess && result.error === null && GUESS_REFUSALS.has(result.status)) {
        return { loaded: false, files: [{ ...file, error: `HTTP status ${result.status}` }], urls: [], truncated: false };
      }
      if (isGuess) return none();
      file.error = result.error ? `${result.error.code}: ${result.error.message}` : `HTTP status ${result.status}`;
      summary.files.push(file);
      continue;
    }
    const mayBeText = !isGuess && new URL(url).pathname.toLowerCase().endsWith('.txt');
    const scan = await scanBody(result.body ?? Buffer.alloc(0), mayBeText, result.truncated);
    if (scan.type === null && isGuess) return none();
    summary.files.push(file);
    file.type = scan.error === null ? /** @type {'urlset'|'index'} */ (scan.type) : 'invalid';
    file.count = scan.locs.length;
    file.error = scan.error;
    if (result.truncated && scan.type !== null) {
      summary.truncated = true;
      file.error ??= 'file larger than the download limit; only the first part was read';
    }

    for (const [i, loc] of scan.locs.entries()) {
      if (i > 0 && i % ADDRESSES_PER_TURN === 0) await nextTurn();
      const target = normalizeUrl(loc);
      if (target === null) continue;
      if (scan.type === 'index') {
        if (!fileSeen.has(target)) {
          fileSeen.add(target);
          queue.push(target);
        }
      } else if (!pageSeen.has(target)) {
        if (summary.urls.length >= maxUrls) {
          summary.truncated = true;
          break;
        }
        pageSeen.add(target);
        summary.urls.push(target);
      }
    }
  }
  return summary;
}
