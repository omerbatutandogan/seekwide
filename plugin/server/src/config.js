import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PLUGIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const pkg = JSON.parse(readFileSync(path.join(PLUGIN_ROOT, 'package.json'), 'utf8'));

/** Plugin version, read from package.json. */
export const VERSION = /** @type {string} */ (pkg.version);

/** Version of the rule set. Bump it whenever a check changes what it reports. */
export const RULES_VERSION = '0.3.10';

/** Version of the JSON written under `.seekwide/`. */
export const SCHEMA_VERSION = 1;

/** Product token matched against robots.txt `User-agent` lines. */
export const PRODUCT_TOKEN = 'seekwide';

export const HOMEPAGE = /** @type {string} */ (pkg.homepage);

/**
 * Link-preview crawlers whose vendor says to block them with a disallow in robots.txt, by their robots.txt token (smo module).
 * Meta's page on its crawlers (read 2026-11-13 and again 2026-11-29) says "In order to block these crawlers, add a disallow
 * for the relevant crawler to robots.txt", and that FacebookExternalHit "might bypass robots.txt when performing security
 * or integrity checks". LinkedIn's sharing page says nothing about robots.txt, X has taken down the card pages that said
 * its crawler respects robots.txt, and Slack says it does not currently honor robots.txt, so their crawlers are not listed.
 */
export const PREVIEW_CRAWLERS = Object.freeze(['facebookexternalhit']);

/** The crawler always identifies itself; it never pretends to be a browser or another bot. */
export const USER_AGENT = `${PRODUCT_TOKEN}/${VERSION} (+${HOMEPAGE})`;

export const LIMITS = Object.freeze({
  maxPagesDefault: 25,
  maxPagesHardCap: 500,
  requestTimeoutMs: 15_000,
  maxBodyBytes: 5 * 1024 * 1024,
  // Googlebot follows up to 10 redirect hops, so a chain is only called broken beyond that.
  maxRedirects: 10,
  ratePerSecDefault: 1,
  ratePerSecMax: 2,
  crawlDelayMaxSec: 10,
  // A crawl that is still going after this long stops as truncated. 500 pages at
  // one request a second take about 9 minutes; a long crawl-delay can make it hours.
  crawlMaxMs: 30 * 60_000,
  // Enough for the index of a WordPress shop and the eight files it names (posts, pages, products, categories, tags,
  // product categories, product tags, users). Each file is one more request, with the usual pause before it.
  maxSitemapFiles: 9,
  maxSitemapUrls: 5000,
  maxOutboundChecks: 50,
  outboundConcurrency: 4,
  textExcerptChars: 2000,
  // A page's own content, without its menus, header, footer and side blocks, which one check reads whole
  // (seo.keywords.unlinked_mention): enough for a long article (about 8,000 words). It is kept only in the crawl file, never in a run or a tool result: 200 pages add at most 10 million
  // characters to it, and a page shorter than this adds its own length.
  bodyTextChars: 50_000,
  maxStringLength: 300,
  // A check that lists several searches or pages writes them as one observed text; it is clipped later, so the
  // first five of a list of long searches still fit.
  maxObservedLength: 1000,
  maxRelatedUrls: 20,
  // Core Web Vitals. A PageSpeed Insights test loads the page in a real browser
  // at Google and takes many seconds, so only a few pages are tested.
  vitalsPagesDefault: 3,
  vitalsPagesMax: 10,
  psiTimeoutMs: 60_000,
  psiConcurrency: 3,
  // A PageSpeed Insights answer carries screenshots and is far larger than a page.
  psiMaxBodyBytes: 16 * 1024 * 1024,
  // No new PageSpeed Insights test starts once this much time has passed.
  vitalsDeadlineMs: 90_000,
  // Image files (media module): each one costs a request or two, so only a few distinct images are checked.
  maxImageChecks: 50,
  imageCheckConcurrency: 4,
  // No new image request starts once this much time has passed.
  imageCheckDeadlineMs: 90_000,
  // Sharing images (smo module): the og:image files of the crawled pages, each read for its first 64 KiB to learn
  // its pixel size, so fewer of them than of the media module's images.
  maxSocialImageChecks: 20,
  socialImageReadBytes: 64 * 1024,
  // /seekwide:fix: the project's own image files whose pixel size an image fix needs, each read for its first
  // socialImageReadBytes only.
  maxFixImageReads: 200,
  // App association files (aso module): read whole up to this size.
  appFileMaxBytes: 1024 * 1024,
  // /llms.txt (ai module): only its first part is read, enough for its title line and links.
  llmsTxtMaxBytes: 256 * 1024,
  // WordPress (security module): a plugin's readme.txt or a theme's style.css names its version in its first lines.
  wordpressFileReadBytes: 8 * 1024,
  // Wordfence Intelligence's production feed is one JSON document of hundreds of megabytes, read at most once a day,
  // record by record as it arrives (util/json-records.js): the cap is on the bytes passed through, not on memory, which
  // holds one raw record (at most wordfenceRecordMaxBytes) and the reduced records. The timeout covers the whole
  // transfer, long enough for a slow line.
  wordfenceFeedMaxBytes: 1024 * 1024 * 1024,
  wordfenceRecordMaxBytes: 2 * 1024 * 1024,
  wordfenceTimeoutMs: 600_000,
});

export const MODULES = Object.freeze(['seo', 'links', 'security', 'media', 'smo', 'aso', 'ai', 'cro', 'sxo']);

/**
 * Scores a module's checks can count toward instead of the module's own, with
 * the module they belong to. The security headers protect visitors and say
 * nothing about a hack, so they are scored apart from the signs of one: a clean
 * site is not read as insecure because of its headers alone. The WordPress
 * vulnerability checks are scored apart for the same reason, in both directions:
 * a listed vulnerability is not a sign of a hack, and most sites are not
 * WordPress or have no Wordfence key set, so their skipped checks must not
 * lower the coverage of the signs of a hack.
 */
export const SCORE_GROUPS = Object.freeze({ security_headers: 'security', security_wordpress: 'security' });

/**
 * Scores given as a count of the scored checks that passed instead of 0–100,
 * with what they count. The security headers are three checks of one page: as
 * "0/100" a site without them read like a verdict on the site, while "0 of 3
 * recommended headers set" says what was measured. The ai module is counted
 * for the same reason, and so that it is never read as an "AI score": a few
 * documented readiness checks make a poor percentage and promise nothing about
 * AI answers. The WordPress vulnerability checks are three (core, plugins,
 * themes), so they are counted too. Such a score is null and comes with `count` (`checks/scoring.js`).
 */
export const COUNTED_SCORES = Object.freeze({
  security_headers: 'recommended headers set', security_wordpress: 'WordPress vulnerability checks passed', ai: 'AI readiness checks passed',
});

export const SEVERITIES = Object.freeze(['critical', 'high', 'medium', 'low', 'info']);

/**
 * Things a check may require before it can run. The engine skips checks whose requirements are not met.
 * The crawl provides the first three, the external link check `outbound`, the check of image files
 * (media module) `image_files`, the check of sharing images (smo module) `social_images`, the read of the app association
 * files (aso module) `app_files`, the read of /llms.txt (ai module) `llms_txt`, and the Core Web Vitals measurement
 * `lab_data` and `field_data`. The crawl provides `ai_robots` when it recorded what robots.txt tells AI crawlers, and `ai_pages`
 * when its page records carry the ai module's page signals (rule set 0.2.0 and later), and `form_pages` when they carry the
 * cro module's reading of forms (rule set 0.2.1 and later). The Core Web Vitals measurement provides `lab_audits` when its
 * lab tests carry Lighthouse's accessibility and best-practices audits (cro module). `live_site` is provided for
 * a crawl of a site that is not on this machine: the responses of a local development server (its headers, scheme and
 * redirects) say nothing about the deployed site. `wordpress_feed` is provided when the crawl shows no WordPress on the site (there
 * is nothing to compare) or when Wordfence Intelligence's feed was loaded for it (security module). `audit_run` provides
 * `page_targets` when the site profile names the search a page is meant for or a Search Console export filtered to a page
 * of the site gives one, `search_queries` when the stored Search Console import has queries or the profile has target
 * queries, and `page_queries` when two or more pages of the site have such a page export (seo.keywords.*).
 */
export const CAPABILITIES = Object.freeze(['full_crawl', 'sitemap', 'robots', 'outbound', 'lab_data', 'field_data', 'live_site', 'image_files', 'social_images', 'app_files', 'llms_txt', 'ai_robots', 'ai_groups', 'ai_pages', 'form_pages', 'entity_pages', 'agent_pages', 'local_pages', 'article_pages', 'product_pages', 'lab_audits', 'wordpress_feed', 'page_targets', 'search_queries', 'page_queries', 'keyword_research']);

/** An API key is sent in a request header, so it must be printable ASCII without spaces. */
const API_KEY_PATTERN = /^[\x21-\x7E]{1,256}$/;

/**
 * The Google API key from the plugin settings, or null when none is set.
 * Blank values, an unsubstituted placeholder such as "${user_config.google_api_key}"
 * and values that could not be sent in a header all count as not set.
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {string|null}
 */
export function googleApiKey(env = process.env) {
  return googleApiKeySetting(env).key;
}

/**
 * What the plugin settings hold for the Google API key: the key, nothing, or
 * a value that is set but cannot be used, because no request header can carry
 * it (a space or a line break inside, a character outside printable ASCII, or
 * more than 256 characters). Blank values and an unsubstituted placeholder
 * count as nothing.
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {{key: string|null, unusable: boolean}}  `unusable` is true only when a value is set and `key` is null.
 */
export function googleApiKeySetting(env = process.env) {
  const value = (env.SEEKWIDE_GOOGLE_API_KEY ?? '').trim();
  if (value === '' || value.includes('${')) return { key: null, unusable: false };
  return API_KEY_PATTERN.test(value) ? { key: value, unusable: false } : { key: null, unusable: true };
}

/**
 * What the plugin settings hold for the Wordfence Intelligence API key, read like the Google API key
 * (`googleApiKeySetting`): the key, nothing, or a value that is set but cannot be sent in a header.
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {{key: string|null, unusable: boolean}}
 */
export function wordfenceApiKeySetting(env = process.env) {
  const value = (env.SEEKWIDE_WORDFENCE_API_KEY ?? '').trim();
  if (value === '' || value.includes('${')) return { key: null, unusable: false };
  return API_KEY_PATTERN.test(value) ? { key: value, unusable: false } : { key: null, unusable: true };
}

/**
 * The settings the tools read from the environment: the report brand and logo.
 * Nothing else is handed on, so a secret in the server's environment, such as
 * the Google or Wordfence API key, cannot reach a tool or its result.
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {{SEEKWIDE_REPORT_BRAND?: string, SEEKWIDE_REPORT_LOGO?: string}}
 */
export function toolSettings(env = process.env) {
  return { SEEKWIDE_REPORT_BRAND: env.SEEKWIDE_REPORT_BRAND, SEEKWIDE_REPORT_LOGO: env.SEEKWIDE_REPORT_LOGO };
}

/**
 * Directory for caches that may be deleted at any time (crawl results).
 * Claude Code passes `CLAUDE_PLUGIN_DATA`; outside Claude Code a per-user cache directory is used.
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {string}
 */
export function dataDir(env = process.env) {
  for (const candidate of [env.SEEKWIDE_DATA_DIR, env.CLAUDE_PLUGIN_DATA]) {
    // An unsubstituted placeholder such as "${CLAUDE_PLUGIN_DATA}" means the variable was not set.
    if (candidate && !candidate.includes('${')) return candidate;
  }
  return path.join(os.homedir(), '.cache', 'seekwide');
}

/**
 * A variable's value, or null when it is unset, empty or an unsubstituted
 * placeholder such as "${CLAUDE_PROJECT_DIR}" or "${user_config.project_dir}".
 * @param {string | undefined} value
 * @returns {string | null}
 */
function setting(value) {
  return value && !value.includes('${') ? value : null;
}

/**
 * Directory that receives `.seekwide/` when a tool call does not name one:
 * Claude Code's project folder, else the folder the user gave this server in
 * SEEKWIDE_PROJECT_DIR, else the working folder, but only under Claude Code.
 * Other clients start servers in a folder of their own choosing (Claude
 * Desktop uses "/"), and a guessed folder would mix one site's profile, plan
 * and runs with another's, so outside Claude Code there is no default: null.
 * @param {NodeJS.ProcessEnv} [env]
 * @param {() => string} [cwd]
 * @returns {string | null}
 */
export function defaultProjectDir(env = process.env, cwd = process.cwd) {
  const named = setting(env.CLAUDE_PROJECT_DIR) ?? setting(env.SEEKWIDE_PROJECT_DIR);
  if (named) return named;
  // plugin/.mcp.json sets SEEKWIDE_CLIENT, so the default does not rest on the variables Claude Code happens to pass.
  const underClaudeCode = env.SEEKWIDE_CLIENT === 'claude-code' || env.CLAUDECODE === '1' || setting(env.CLAUDE_PLUGIN_ROOT) !== null;
  return underClaudeCode ? cwd() : null;
}
