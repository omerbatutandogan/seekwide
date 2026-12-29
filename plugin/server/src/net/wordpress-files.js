// Reading the version of a WordPress plugin or theme of the audited site (security module): the first few KiB of a
// plugin's readme.txt or a theme's style.css, one at a time, after robots.txt, through the polite reader the aso and
// ai modules use.

import { LIMITS } from '../config.js';
import { versionFileUrl } from '../checks/security/wordpress-detect.js';
import { cleanVersion } from '../util/php-version.js';
import { isBotChallenge } from '../crawl/challenge.js';
import { nextTurn } from './polite.js';
import { createSiteFileReader } from './site-files.js';

/** @import { ComponentVersion } from '../types.js' */
/** @import { SiteFileOptions } from './site-files.js' */

/**
 * The value of a file header as WordPress reads it (`get_file_data`): a line that starts with optional spaces, tabs,
 * `/`, `*`, `#` or `@`, then the name and a colon, case-insensitive; the first such line counts.
 * @param {string} body
 * @param {string} name  "Stable tag" or "Version".
 * @returns {string|null}
 */
export function fileHeader(body, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`^(?:[ \\t]*<\\?php)?[ \\t/*#@]*${escaped}:(.*)$`, 'mi').exec(body);
  return match === null ? null : match[1].replace(/\s*(?:\*\/|\?>).*$/, '').trim();
}

/** The start of the reason a file was not requested after the site refused another (`wordpressNotes` looks for it). */
export const STOPPED_PREFIX = 'the site refused the crawler';

/**
 * Read the version of each plugin and theme, in the order given.
 *
 * Guarantees: everything `createSiteFileReader` guarantees (robots.txt first, read once and shared with the crawl's
 * reading of it in this process; one request at a time per host at the given pace; redirects only where `sameSite`
 * allows). Only `<origin><base>/wp-content/plugins/<slug>/readme.txt` and `<origin><base>/wp-content/themes/<slug>/style.css` are
 * requested, one GET each that reads at most `LIMITS.wordpressFileReadBytes`, one after the other. A component past
 * `max` is not requested. After a 429, a 503 or a bot challenge nothing more is requested: the rest are `not_requested`
 * with a reason that starts with `STOPPED_PREFIX`. The body is never kept: only the version.
 * @param {string} siteOrigin
 * @param {{kind: 'plugin'|'theme', slug: string, base?: string}[]} components  `base`: the folder WordPress is installed in.
 * @param {SiteFileOptions & {max?: number}} [options]
 * @returns {Promise<Map<string, ComponentVersion>>}  By `<kind>:<slug>`.
 */
export async function readWordpressVersions(siteOrigin, components, options = {}) {
  const { max = components.length, ...readerOptions } = options;
  const reader = createSiteFileReader(siteOrigin, readerOptions);
  /** @type {Map<string, ComponentVersion>} */
  const versions = new Map();
  /** @type {string|null} */
  let stopped = null;
  for (const [at, { kind, slug, base = '' }] of components.entries()) {
    const url = versionFileUrl(reader.origin, { kind, slug, base });
    /** @param {ComponentVersion['outcome']} outcome @param {string|null} reason @param {string|null} [version] */
    const put = (outcome, reason, version = null) => versions.set(`${kind}:${slug}`, { kind, slug, url, version, outcome, reason });
    if (stopped !== null) {
      put('not_requested', stopped);
      continue;
    }
    if (at >= max) {
      put('not_requested', `only ${max} plugins and themes are read per audit`);
      continue;
    }
    // One that robots.txt disallows is not requested, and without a request there is no pause: let other work run before each.
    await nextTurn();
    const answer = await reader.read(url, { accept: 'text/plain,text/css;q=0.9,*/*;q=0.5', maxBytes: LIMITS.wordpressFileReadBytes });
    if (answer.stopped !== null) {
      put(answer.stopped.outcome, answer.stopped.reason === 'Disallowed by robots.txt' ? null : answer.stopped.reason);
      continue;
    }
    const result = /** @type {import('../types.js').FetchResult} */ (answer.result);
    const file = kind === 'plugin' ? 'readme.txt' : 'style.css';
    if (result.status === 404 || result.status === 410) {
      put('not_found', null);
      continue;
    }
    if (result.status === 429 || result.status === 503 || isBotChallenge(result)) {
      const answered = isBotChallenge(result) ? 'a bot challenge' : `HTTP ${result.status}`;
      stopped = `${STOPPED_PREFIX} (${answered} for ${url}), so no other plugin or theme file was requested`;
      put('unverifiable', `the site answered ${answered}`);
      continue;
    }
    if (result.status !== 200) {
      put('unverifiable', `the site answered HTTP ${result.status}`);
      continue;
    }
    // A redirect to another address (the home page of a site that answers every address) is not the file.
    if (answer.final_url !== null && !new URL(answer.final_url).pathname.endsWith(`/${file}`)) {
      put('not_found', null);
      continue;
    }
    const body = (result.body ?? Buffer.alloc(0)).toString('utf8').replace(/^\uFEFF/, '');
    if (body.trimStart().startsWith('<')) {
      put('not_found', null);
      continue;
    }
    const version = cleanVersion(fileHeader(body, kind === 'plugin' ? 'Stable tag' : 'Version'));
    if (version === null) put('no_version', null);
    else put('read', null, version);
  }
  return versions;
}
