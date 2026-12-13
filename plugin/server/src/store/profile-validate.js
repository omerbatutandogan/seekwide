import { hasPlainHost } from '../util/plain-host.js';
import { normalizeUrl } from '../util/url.js';
import { clip, collapseWhitespace, stripHidden } from '../util/strings.js';
import { SOCIAL_PLATFORMS } from '../imports/social-data.js';

export const BUSINESS_MODELS = Object.freeze(['b2b_saas', 'ecommerce', 'local_service', 'publisher', 'mobile_app', 'international', 'other']);
/**
 * What the site wants AI crawlers to do (ai module): read everything, read for search but not train, or neither. Unset
 * means not stated: a block is then reported as something to check against the owner's intent.
 */
export const AI_POLICIES = Object.freeze(['allow_all', 'allow_search', 'block_all']);

// relationship, goals, platform and guidance are read by the skills, to decide what to ask, in what order to present
// findings and how to word a fix. No check reads them: they never change a finding or a score.
/** Whose site this is: the user's own, or a client's (reports are then written for the client). */
export const RELATIONSHIPS = Object.freeze(['own', 'client']);
/** What the user wants from the site now. Several may apply. */
export const GOALS = Object.freeze(['organic_traffic', 'sales_leads', 'local_customers', 'ai_readiness', 'health_check', 'migration']);
/** What the site is built with, so a fix can be described in that system's own settings. */
export const PLATFORMS = Object.freeze(['wordpress', 'shopify', 'wix', 'squarespace', 'webflow', 'nextjs', 'static_html', 'other']);
/** How much the skills ask before and after an audit: step by step, or only what they cannot do without. */
export const GUIDANCE_LEVELS = Object.freeze(['guided', 'brief']);
/**
 * The social platforms (besides YouTube) the user chose to bring search terms from. Absent or empty: the skills do
 * not offer social search. Read by the skills, and by search_data_import to note terms of a platform not chosen.
 */
export { SOCIAL_PLATFORMS };

/** The fields of a profile besides `schema_version` and `updated_at`, in the order they are written. */
export const PROFILE_FIELDS = Object.freeze([
  'site_url', 'brand', 'business_model', 'markets', 'competitors', 'target_queries', 'page_targets', 'report', 'apps', 'ai_policy',
  'relationship', 'goals', 'platform', 'guidance', 'social_platforms',
]);
/** Page targets a profile holds, at most, and the longest search one names. */
export const MAX_PAGE_TARGETS = 50;
export const MAX_TARGET_QUERY = 100;
const TOP_LEVEL = new Set(['schema_version', ...PROFILE_FIELDS, 'updated_at']);
/** Unknown keys named in an error, and how much of each name is shown. */
const MAX_UNKNOWN_NAMED = 5;
const MAX_KEY_SHOWN = 40;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

/** @typedef {{field: string, message: string}} FieldError */

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * @param {Record<string, unknown>} object
 * @param {Iterable<string>} allowed
 * @param {string} prefix
 * @param {FieldError[]} errors
 */
function rejectUnknown(object, allowed, prefix, errors) {
  const known = new Set(allowed);
  const unknown = Object.keys(object).filter((key) => !known.has(key));
  // A profile can come with a repository, so its key names are not repeated at length.
  for (const key of unknown.slice(0, MAX_UNKNOWN_NAMED)) {
    errors.push({ field: `${prefix}${clip(stripHidden(key), MAX_KEY_SHOWN)}`, message: 'is not a known profile field' });
  }
  if (unknown.length > MAX_UNKNOWN_NAMED) {
    errors.push({ field: `${prefix}*`, message: `has ${unknown.length - MAX_UNKNOWN_NAMED} more fields that are not known profile fields` });
  }
}

/**
 * A trimmed, whitespace-collapsed, non-empty string without control characters.
 * @param {unknown} value
 * @param {string} field
 * @param {FieldError[]} errors
 * @param {{max?: number, collapse?: boolean}} [options]
 * @returns {string|null}
 */
function cleanText(value, field, errors, { max = 200, collapse = true } = {}) {
  if (typeof value !== 'string') {
    errors.push({ field, message: 'must be a string' });
    return null;
  }
  const cleaned = collapse ? collapseWhitespace(value) : value.trim();
  // Tested before cleaning, which would remove them: a control character is refused, not dropped.
  const spaced = collapse ? value.replace(/\s+/g, ' ') : value;
  if (cleaned === '') errors.push({ field, message: 'must not be empty' });
  else if (CONTROL_CHARS.test(spaced)) errors.push({ field, message: 'must not contain control characters' });
  else if (cleaned.length > max) errors.push({ field, message: `must be at most ${max} characters` });
  else return cleaned;
  return null;
}

/**
 * @param {unknown} value
 * @param {string} field
 * @param {FieldError[]} errors
 * @param {{maxItems: number, max?: number}} limits
 * @returns {string[]|null}
 */
function cleanList(value, field, errors, { maxItems, max }) {
  if (!Array.isArray(value)) {
    errors.push({ field, message: 'must be an array of strings' });
    return null;
  }
  if (value.length > maxItems) errors.push({ field, message: `must have at most ${maxItems} entries` });
  const seen = new Set();
  value.slice(0, maxItems).forEach((item, index) => {
    const cleaned = cleanText(item, `${field}[${index}]`, errors, { max });
    if (cleaned !== null) seen.add(cleaned);
  });
  return [...seen];
}

/**
 * @param {unknown} value
 * @param {string} field
 * @param {FieldError[]} errors
 * @returns {string|null}
 */
function languageTag(value, field, errors) {
  if (typeof value === 'string' && value.length <= 35) {
    try {
      const [canonical] = Intl.getCanonicalLocales(value.trim());
      if (canonical) return canonical;
    } catch {
      // Falls through to the error below.
    }
  }
  errors.push({ field, message: 'must be a language tag such as "en" or "pt-BR"' });
  return null;
}

/**
 * @param {unknown} value
 * @param {FieldError[]} errors
 * @returns {{country: string, languages: string[]}[]|null}
 */
function cleanMarkets(value, errors) {
  if (!Array.isArray(value)) {
    errors.push({ field: 'markets', message: 'must be an array of {country, languages}' });
    return null;
  }
  if (value.length > 50) errors.push({ field: 'markets', message: 'must have at most 50 entries' });
  /** @type {{country: string, languages: string[]}[]} */
  const markets = [];
  value.slice(0, 50).forEach((item, index) => {
    const field = `markets[${index}]`;
    if (!isPlainObject(item)) {
      errors.push({ field, message: 'must be an object with country and languages' });
      return;
    }
    rejectUnknown(item, ['country', 'languages'], `${field}.`, errors);
    const country = typeof item.country === 'string' && /^[A-Za-z]{2}$/.test(item.country.trim()) ? item.country.trim().toUpperCase() : null;
    if (country === null) errors.push({ field: `${field}.country`, message: 'must be a two-letter country code such as "US"' });
    let languages = null;
    if (!Array.isArray(item.languages) || item.languages.length === 0 || item.languages.length > 10) {
      errors.push({ field: `${field}.languages`, message: 'must be an array of 1 to 10 language tags' });
    } else {
      const tags = item.languages.map((tag, i) => languageTag(tag, `${field}.languages[${i}]`, errors));
      if (!tags.includes(null)) languages = [...new Set(/** @type {string[]} */ (tags))];
    }
    if (country !== null && languages !== null) markets.push({ country, languages });
  });
  return markets;
}

/**
 * The search a page is meant for, one entry per page and search: `url` an http(s) URL, normalized as `site_url` is,
 * `query` text of 1 to 100 characters. An entry named twice is kept once.
 * @param {unknown} value
 * @param {FieldError[]} errors
 * @returns {{url: string, query: string}[]|null}
 */
function cleanPageTargets(value, errors) {
  if (!Array.isArray(value)) {
    errors.push({ field: 'page_targets', message: 'must be an array of {url, query}' });
    return null;
  }
  if (value.length > MAX_PAGE_TARGETS) errors.push({ field: 'page_targets', message: `must have at most ${MAX_PAGE_TARGETS} entries` });
  /** @type {Map<string, {url: string, query: string}>} */
  const targets = new Map();
  value.slice(0, MAX_PAGE_TARGETS).forEach((item, index) => {
    const field = `page_targets[${index}]`;
    if (!isPlainObject(item)) {
      errors.push({ field, message: 'must be an object with url and query' });
      return;
    }
    rejectUnknown(item, ['url', 'query'], `${field}.`, errors);
    const url = typeof item.url === 'string' && item.url.length <= 2048 ? normalizeUrl(item.url) : null;
    if (url === null) errors.push({ field: `${field}.url`, message: 'must be an http or https URL such as "https://example.com/pricing"' });
    const query = cleanText(item.query, `${field}.query`, errors, { max: MAX_TARGET_QUERY });
    if (url !== null && query !== null) targets.set(`${url}\n${query}`, { url, query });
  });
  return [...targets.values()];
}

/** An app identifier: the Application Identifier Prefix (the Team ID), a dot, and the bundle ID (Apple, Supporting associated domains). */
const IOS_APP_ID = /^[A-Za-z0-9]{1,20}\.[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*$/;
/** An Android package name: two or more segments of letters, digits and underscores, each starting with a letter. */
const ANDROID_PACKAGE = /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/;
const MAX_APPS = 10;

/**
 * @param {unknown} value
 * @param {string} field
 * @param {RegExp} pattern
 * @param {string} form  The expected form of one entry, for the error message.
 * @param {FieldError[]} errors
 * @returns {string[]|null}
 */
function idList(value, field, pattern, form, errors) {
  if (!Array.isArray(value) || value.length > MAX_APPS) {
    errors.push({ field, message: `must be an array of at most ${MAX_APPS} entries, each ${form}` });
    return null;
  }
  const ids = value.map((item) => (typeof item === 'string' ? item.trim() : ''));
  const bad = ids.findIndex((id) => id.length > 255 || !pattern.test(id));
  if (bad !== -1) {
    errors.push({ field: `${field}[${bad}]`, message: `must be ${form}` });
    return null;
  }
  return [...new Set(ids)];
}

/**
 * @param {unknown} value
 * @param {FieldError[]} errors
 * @returns {Record<string, unknown>|null}
 */
function cleanApps(value, errors) {
  if (!isPlainObject(value)) {
    errors.push({ field: 'apps', message: 'must be an object with ios and/or android' });
    return null;
  }
  rejectUnknown(value, ['ios', 'android'], 'apps.', errors);
  /** @type {Record<string, unknown>} */
  const apps = {};
  /** @type {[string, string, string, RegExp, string][]} */
  const platforms = [
    ['ios', 'app_ids', 'universal_links', IOS_APP_ID, 'an app identifier such as "ABCDE12345.com.example.app" (Team ID, a dot, bundle ID)'],
    ['android', 'packages', 'app_links', ANDROID_PACKAGE, 'a package name such as "com.example.app"'],
  ];
  for (const [platform, listKey, flagKey, pattern, form] of platforms) {
    const entry = value[platform];
    if (entry === undefined) continue;
    if (!isPlainObject(entry)) {
      errors.push({ field: `apps.${platform}`, message: `must be an object with ${listKey} and ${flagKey}` });
      continue;
    }
    rejectUnknown(entry, [listKey, flagKey], `apps.${platform}.`, errors);
    const list = entry[listKey] === undefined ? [] : idList(entry[listKey], `apps.${platform}.${listKey}`, pattern, form, errors);
    const flag = entry[flagKey] ?? false;
    if (typeof flag !== 'boolean') errors.push({ field: `apps.${platform}.${flagKey}`, message: 'must be true or false' });
    apps[platform] = { [listKey]: list, [flagKey]: flag };
  }
  return apps;
}

/**
 * @param {unknown} value
 * @param {string} field
 * @param {readonly string[]} allowed
 * @param {FieldError[]} errors
 * @returns {string[]|null}  The values in the order of `allowed`, each once.
 */
function cleanChoices(value, field, allowed, errors) {
  if (!Array.isArray(value)) {
    errors.push({ field, message: `must be an array of ${allowed.join(', ')}` });
    return null;
  }
  const bad = value.findIndex((item) => !allowed.includes(item));
  if (bad !== -1) {
    errors.push({ field: `${field}[${bad}]`, message: `must be one of ${allowed.join(', ')}` });
    return null;
  }
  return allowed.filter((item) => value.includes(item));
}

/**
 * Validate and normalize a profile. Every problem is collected, so the caller
 * can name all bad fields at once. `schema_version` and `updated_at` are not
 * part of the result; the caller sets them.
 * @param {unknown} input
 * @returns {{profile: Record<string, unknown>|null, errors: FieldError[]}}
 */
export function normalizeProfile(input) {
  if (!isPlainObject(input)) return { profile: null, errors: [{ field: 'profile', message: 'must be an object' }] };
  /** @type {FieldError[]} */
  const errors = [];
  /** @type {Record<string, unknown>} */
  const profile = {};

  const siteUrl = typeof input.site_url === 'string' && input.site_url.length <= 2048 ? normalizeUrl(input.site_url) : null;
  if (siteUrl === null) errors.push({ field: 'site_url', message: 'must be an http or https URL such as "https://example.com"' });
  else if (!hasPlainHost(siteUrl)) errors.push({ field: 'site_url', message: 'must have a host name of letters, digits, hyphens and dots (an international name in its xn-- form), or an IP address' });
  profile.site_url = siteUrl;

  if (!isPlainObject(input.brand)) {
    errors.push({ field: 'brand', message: 'must be an object with a name' });
  } else {
    rejectUnknown(input.brand, ['name', 'alternate_names'], 'brand.', errors);
    /** @type {Record<string, unknown>} */
    const brand = { name: cleanText(input.brand.name, 'brand.name', errors) };
    if (input.brand.alternate_names !== undefined) {
      brand.alternate_names = cleanList(input.brand.alternate_names, 'brand.alternate_names', errors, { maxItems: 20 });
    }
    profile.brand = brand;
  }

  if (input.business_model !== undefined) {
    if (BUSINESS_MODELS.includes(/** @type {string} */ (input.business_model))) profile.business_model = input.business_model;
    else errors.push({ field: 'business_model', message: `must be one of ${BUSINESS_MODELS.join(', ')}` });
  }
  if (input.markets !== undefined) profile.markets = cleanMarkets(input.markets, errors);
  if (input.competitors !== undefined) profile.competitors = cleanList(input.competitors, 'competitors', errors, { maxItems: 20 });
  if (input.target_queries !== undefined) profile.target_queries = cleanList(input.target_queries, 'target_queries', errors, { maxItems: 50 });
  if (input.page_targets !== undefined) profile.page_targets = cleanPageTargets(input.page_targets, errors);

  if (input.report !== undefined) {
    if (!isPlainObject(input.report)) {
      errors.push({ field: 'report', message: 'must be an object' });
    } else {
      rejectUnknown(input.report, ['brand_name', 'logo_path'], 'report.', errors);
      /** @type {Record<string, string|null>} */
      const report = {};
      if (input.report.brand_name !== undefined) report.brand_name = cleanText(input.report.brand_name, 'report.brand_name', errors);
      if (input.report.logo_path !== undefined) {
        report.logo_path = cleanText(input.report.logo_path, 'report.logo_path', errors, { max: 1000, collapse: false });
      }
      profile.report = report;
    }
  }
  if (input.apps !== undefined) profile.apps = cleanApps(input.apps, errors);
  if (input.ai_policy !== undefined && input.ai_policy !== null) {
    if (AI_POLICIES.includes(/** @type {string} */ (input.ai_policy))) profile.ai_policy = input.ai_policy;
    else errors.push({ field: 'ai_policy', message: `must be one of ${AI_POLICIES.join(', ')}, or null for not stated` });
  }
  for (const [field, allowed] of /** @type {[string, readonly string[]][]} */ ([['relationship', RELATIONSHIPS], ['platform', PLATFORMS], ['guidance', GUIDANCE_LEVELS]])) {
    const value = input[field];
    if (value === undefined || value === null) continue;
    if (allowed.includes(/** @type {string} */ (value))) profile[field] = value;
    else errors.push({ field, message: `must be one of ${allowed.join(', ')}, or null for not stated` });
  }
  if (input.goals !== undefined) profile.goals = cleanChoices(input.goals, 'goals', GOALS, errors);
  if (input.social_platforms !== undefined) profile.social_platforms = cleanChoices(input.social_platforms, 'social_platforms', SOCIAL_PLATFORMS, errors);
  rejectUnknown(input, TOP_LEVEL, '', errors);
  return { profile: errors.length === 0 ? profile : null, errors };
}
