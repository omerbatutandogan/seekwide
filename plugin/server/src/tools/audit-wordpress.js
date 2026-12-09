// What audit_run collects for the WordPress checks of the security module before the checks run: Wordfence
// Intelligence's feed (with the key bound into deps, never seen here) and the versions of the site's plugins and
// themes, read from their readme.txt and style.css. Also what the notes say.

/** @import { CrawlResult, WordPressData } from '../types.js' */
/** @import { ToolDeps } from './index.js' */
/** @import { WordPressDetection } from '../checks/security/wordpress-detect.js' */

import { LIMITS } from '../config.js';
import { MAX_VERSION_READS, detectWordpress } from '../checks/security/wordpress-detect.js';
import { log } from '../log.js';
import { STOPPED_PREFIX } from '../net/wordpress-files.js';
import { isInternalUrl } from '../util/site-identity.js';
import { originOf } from '../util/url.js';

export const WORDPRESS_OLD_CRAWL = 'Needs what the pages say about WordPress (the generator tag and the files under /wp-includes/ and /wp-content/). This crawl was made before rule set 0.3.0 and did not record it. Crawl the site again.';
export const WORDPRESS_FAILED = 'The WordPress checks could not run because of an internal error. The rest of the audit is not affected.';
export const VERSIONS_NOT_ASKED = 'plugin and theme versions were not read (check_wordpress_versions was false)';
export const VERSIONS_REFUSED = 'the site refused the crawler (a bot challenge or rate limiting), so nothing more was requested from it';
export const VERSIONS_FAILED = 'the plugin and theme files could not be read because of an internal error';

const REFUSALS = new Set(['bot_challenge', 'rate_limited']);

/** audit_run's argument for the WordPress checks. */
export const WORDPRESS_ARGUMENTS = Object.freeze({
  check_wordpress_versions: {
    type: 'boolean',
    default: true,
    description: `With the security module, on a WordPress site and with a Wordfence API key set: read the version of up to ${MAX_VERSION_READS} plugins and themes ` +
      `the pages load from the site itself, from the first ${LIMITS.wordpressFileReadBytes / 1024} KiB of each plugin's readme.txt and each theme's style.css, ` +
      'one request at a time after robots.txt. Never on another host.',
  },
});

/**
 * @typedef {Object} WordPressCollected
 * @property {WordPressData|null} data
 * @property {string|undefined} reason   Why the checks are skipped, when they are.
 * @property {WordPressDetection|null} detection
 */

/**
 * Load the feed and read the versions for the WordPress checks. Nothing is downloaded for a site that shows no
 * WordPress, and nothing is requested from the site without the feed (a version is of no use without it). Never throws
 * but when the audit was cancelled.
 * @param {ToolDeps} deps
 * @param {CrawlResult} crawl
 * @param {{requested: boolean, check: boolean, signal?: AbortSignal}} options
 * @returns {Promise<WordPressCollected>}
 */
export async function collectWordpress(deps, crawl, { requested, check, signal }) {
  if (!requested) return { data: null, reason: undefined, detection: null };
  try {
    const detection = detectWordpress(crawl);
    if (!detection.recorded) return { data: null, reason: WORDPRESS_OLD_CRAWL, detection };
    if (!detection.wordpress) return { data: { feed: null, versions: new Map(), versions_reason: null }, reason: undefined, detection };
    const loaded = await deps.loadWordfenceFeed(signal ? { signal } : {});
    if (!loaded.ok) return { data: null, reason: loaded.reason, detection };
    const components = detection.components.map(({ kind, slug, base }) => ({ kind, slug, base }));
    const refused = (crawl.blocked !== null && REFUSALS.has(crawl.blocked.reason)) || crawl.pages.some((page) => REFUSALS.has(page.fetch_error ?? ''));
    const skip = components.length === 0 ? null : !check ? VERSIONS_NOT_ASKED : refused ? VERSIONS_REFUSED : null;
    if (components.length === 0 || skip !== null) return { data: { feed: loaded.feed, versions: new Map(), versions_reason: skip }, reason: undefined, detection };
    const local = crawl.options.local === true;
    const origin = /** @type {string} */ (originOf(crawl.site_origin));
    const rate = crawl.options.rate_per_sec;
    try {
      const versions = await deps.readWordpressVersions(crawl.site_origin, components, {
        max: MAX_VERSION_READS,
        perHostDelayMs: Number.isFinite(rate) && rate > 0 ? 1000 / rate : 1000 / LIMITS.ratePerSecDefault,
        // A redirect is followed only on the site's own host; for a local site, only on its own origin.
        sameSite: local ? (url) => originOf(url) === origin : (url) => isInternalUrl(url, crawl.site_host, false),
        ...(local ? { fetchOptions: { allowLoopback: origin } } : {}),
        ...(signal ? { signal } : {}),
      });
      return { data: { feed: loaded.feed, versions, versions_reason: null }, reason: undefined, detection };
    } catch (error) {
      if (signal?.aborted) throw error;
      log.error('wordpress version read failed', { message: error instanceof Error ? error.message : String(error) });
      return { data: { feed: loaded.feed, versions: new Map(), versions_reason: VERSIONS_FAILED }, reason: undefined, detection };
    }
  } catch (error) {
    if (signal?.aborted) throw error;
    log.error('wordpress checks failed', { message: error instanceof Error ? error.message : String(error) });
    return { data: null, reason: WORDPRESS_FAILED, detection: null };
  }
}

/**
 * What audit_run's notes say about the WordPress checks.
 * @param {WordPressCollected} collected
 * @returns {string[]}
 */
export function wordpressNotes(collected) {
  const { data, detection } = collected;
  if (data === null) return collected.reason ? [collected.reason] : [];
  if (data.feed === null || detection === null) return [];
  const plugins = detection.components.filter((c) => c.kind === 'plugin').length;
  const themes = detection.components.length - plugins;
  const read = [...data.versions.values()].filter((v) => v.version !== null).length;
  const found = `WordPress${detection.core ? ` ${detection.core.version}` : ''} with ${plugins} ${plugins === 1 ? 'plugin' : 'plugins'} and ${themes} ${themes === 1 ? 'theme' : 'themes'} on the site itself`;
  const versions = detection.components.length === 0 ? '' : data.versions_reason !== null
    ? ` No version was read: ${data.versions_reason}.`
    : ` Versions read for ${read} of ${detection.components.length} (readme.txt "Stable tag", which can differ from the installed version, and style.css "Version").`;
  const stop = [...data.versions.values()].find((v) => v.outcome === 'not_requested' && v.reason?.startsWith(STOPPED_PREFIX));
  const stopped = stop?.reason ? ` Reading stopped: ${stop.reason}.` : '';
  const feed = ` Compared with Wordfence Intelligence's vulnerability feed, downloaded ${data.feed.downloaded_at}${data.feed.cached ? ' (the copy kept for 24 hours)' : ''}; nothing about the site was sent to Wordfence.${data.feed.unread > 0 ? ` ${data.feed.unread} ${data.feed.unread === 1 ? 'record' : 'records'} of the feed could not be read and ${data.feed.unread === 1 ? 'was' : 'were'} left out, so a version listed only there is not reported.` : ''}`;
  return [`${found}.${versions}${stopped}${feed}`];
}
