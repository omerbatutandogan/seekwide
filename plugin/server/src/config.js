import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PLUGIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const pkg = JSON.parse(readFileSync(path.join(PLUGIN_ROOT, 'package.json'), 'utf8'));

/** Plugin version, read from package.json. */
export const VERSION = /** @type {string} */ (pkg.version);

/** Version of the rule set. Bump it whenever a check changes what it reports. */
export const RULES_VERSION = '0.2.9';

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
  maxSitemapFiles: 5,
  maxSitemapUrls: 5000,
  maxOutboundChecks: 50,
  outboundConcurrency: 4,
  textExcerptChars: 2000,
  maxStringLength: 300,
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
});

export const MODULES = Object.freeze(['seo', 'links', 'security', 'media', 'smo', 'aso', 'ai', 'cro', 'sxo']);

/**
 * Scores a module's checks can count toward instead of the module's own, with
 * the module they belong to. The security headers protect visitors and say
 * nothing about a hack, so they are scored apart from the signs of one: a clean
 * site is not read as insecure because of its headers alone.
 */
export const SCORE_GROUPS = Object.freeze({ security_headers: 'security' });

/**
 * Scores given as a count of the scored checks that passed instead of 0–100,
 * with what they count. The security headers are three checks of one page: as
 * "0/100" a site without them read like a verdict on the site, while "0 of 3
 * recommended headers set" says what was measured. The ai module is counted
 * for the same reason, and so that it is never read as an "AI score": a few
 * documented readiness checks make a poor percentage and promise nothing about
 * AI answers. Such a score is null and comes with `count` (`checks/scoring.js`).
 */
export const COUNTED_SCORES = Object.freeze({ security_headers: 'recommended headers set', ai: 'AI readiness checks passed' });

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
 * redirects) say nothing about the deployed site.
 */
export const CAPABILITIES = Object.freeze(['full_crawl', 'sitemap', 'robots', 'outbound', 'lab_data', 'field_data', 'live_site', 'image_files', 'social_images', 'app_files', 'llms_txt', 'ai_robots', 'ai_groups', 'ai_pages', 'form_pages', 'entity_pages', 'agent_pages', 'local_pages', 'article_pages', 'product_pages', 'lab_audits']);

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
  return keySetting(env.SEEKWIDE_GOOGLE_API_KEY);
}

/**
 * What the plugin settings hold for the OpenAI API key (`openai_api_key`), by
 * the rules of `googleApiKeySetting`. Read only in deps.js, to be bound into
 * the one function that calls OpenAI.
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {{key: string|null, unusable: boolean}}
 */
export function openAiKeySetting(env = process.env) {
  return keySetting(env.SEEKWIDE_OPENAI_API_KEY);
}

/**
 * @param {string|undefined} raw
 * @returns {{key: string|null, unusable: boolean}}
 */
function keySetting(raw) {
  const value = (raw ?? '').trim();
  if (value === '' || value.includes('${')) return { key: null, unusable: false };
  return API_KEY_PATTERN.test(value) ? { key: value, unusable: false } : { key: null, unusable: true };
}

/**
 * The settings the tools read from the environment: the report brand and logo,
 * and whether an AI answer sample keeps the answers. Nothing else is handed on,
 * so a secret in the server's environment, such as the Google or OpenAI API
 * key, cannot reach a tool or its result.
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {{SEEKWIDE_REPORT_BRAND?: string, SEEKWIDE_REPORT_LOGO?: string, SEEKWIDE_AI_KEEP_ANSWERS?: string}}
 */
export function toolSettings(env = process.env) {
  return { SEEKWIDE_REPORT_BRAND: env.SEEKWIDE_REPORT_BRAND, SEEKWIDE_REPORT_LOGO: env.SEEKWIDE_REPORT_LOGO, SEEKWIDE_AI_KEEP_ANSWERS: env.SEEKWIDE_AI_KEEP_ANSWERS };
}

const OFF_VALUES = new Set(['false', '0', 'no', 'off']);

/**
 * Whether an AI answer sample keeps the raw answers: the setting
 * `ai_visibility_keep_answers`, true unless it is "false" (or "0", "no",
 * "off", in case a client writes a boolean that way); blank or a placeholder
 * means the default.
 * @param {{SEEKWIDE_AI_KEEP_ANSWERS?: string}} settings  From `toolSettings`.
 * @returns {boolean}
 */
export function keepAnswersSetting(settings) {
  return !OFF_VALUES.has((settings.SEEKWIDE_AI_KEEP_ANSWERS ?? '').trim().toLowerCase());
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
 * Directory that receives `.seekwide/` when a tool call does not name one.
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {string}
 */
export function defaultProjectDir(env = process.env) {
  const fromEnv = env.CLAUDE_PROJECT_DIR;
  if (fromEnv && !fromEnv.includes('${')) return fromEnv;
  return process.cwd();
}
