// WordPress core, plugins and themes in versions that Wordfence Intelligence lists as vulnerable (security module).
// The versions and the feed are collected by audit_run before the checks run (tools/audit-wordpress.js); the checks
// only match them.

/** @import { CheckContext, CheckDef, CheckResult, ComponentVersion, WordfenceFeed } from '../../types.js' */
/** @import { Match } from './wordpress-match.js' */
/** @import { WordPressDetection } from './wordpress-detect.js' */

import { SEVERITIES } from '../../config.js';
import { clip } from '../../util/strings.js';
import { detectWordpress, versionFileUrl } from './wordpress-detect.js';
import { rangeText, severityOfCvss, vulnerabilitiesOf } from './wordpress-match.js';
import { compareVersions } from '../../util/php-version.js';

/** The date the feed's format and terms were read (ARCHITECTURE.md 4.22). */
const VERIFIED = '2026-12-08';
export const WORDFENCE_DOC = 'https://www.wordfence.com/help/wordfence-intelligence/v3-accessing-and-consuming-the-vulnerability-data-feed/';
/** Vulnerabilities listed in one finding, at most; `listed` says how many there are. */
const MAX_LISTED = 5;

/** Where a version came from, in words. */
const SOURCES = Object.freeze({
  generator: 'the generator tag of the pages',
  core_files: 'the ver= of WordPress\'s own files under /wp-includes/',
  plugin: 'the "Stable tag" line of the plugin\'s readme.txt',
  theme: 'the "Version" header of the theme\'s style.css',
});

/** What the version source cannot tell. */
const LIMITS_BY_KIND = Object.freeze({
  core: 'The version is what the pages say; a plugin can remove the generator tag or change the ver= values, so check it in the dashboard (Dashboard → Updates).',
  plugin: 'The version is the "Stable tag" of readme.txt, which names the release the readme describes and can differ from the installed version; check it in the dashboard (Plugins).',
  theme: 'The version is the "Version" header of style.css, the one WordPress shows for the theme; a copied or edited theme can carry a version of its own.',
});

/** @type {WeakMap<object, WordPressDetection>} */
const detections = new WeakMap();

/** @param {CheckContext} ctx @returns {WordPressDetection} */
function detection(ctx) {
  let found = detections.get(ctx.crawl);
  if (!found) {
    found = detectWordpress(ctx.crawl);
    detections.set(ctx.crawl, found);
  }
  return found;
}

/** @param {Match[]} matches @returns {'critical'|'high'|'medium'|'low'} The highest severity of the matched records. */
function highest(matches) {
  const severities = matches.map((match) => severityOfCvss(match.record.cvss));
  return /** @type {'critical'|'high'|'medium'|'low'} */ (SEVERITIES.find((severity) => severities.includes(/** @type {any} */ (severity))) ?? 'medium');
}

/**
 * Where WordPress is installed, for the evidence: nothing at the root; the folder, and the other folders that load the
 * component too, whose version was not read.
 * @param {{base?: string, other_bases?: string[]}} [component]
 * @returns {Record<string, unknown>}
 */
function installOf(component) {
  const base = component?.base ?? '';
  const others = component?.other_bases ?? [];
  return {
    ...(base === '' ? {} : { install_folder: base }),
    ...(others.length === 0 ? {} : {
      also_loaded_under: others.map((other) => other || '/'),
      version_note: `The version was read in ${base || '/'}, the first install folder seen; the same slug under ${others.map((other) => other || '/').join(', ')} can be another install with another version.`,
    }),
  };
}

/** Patched versions shown per record, at most. */
const MAX_PATCHED = 5;

/**
 * The patched versions of a record that are above the installed version, lowest first. A record lists the fixed
 * release of every branch (WordPress backports fixes to old branches, 4.7.40 and 7.1.4 alike), so the ones at or
 * below the installed version say nothing about updating it.
 * @param {Match['software']} software
 * @param {string} version
 * @returns {string[]}
 */
function patchedAbove(software, version) {
  return [...new Set(software.patched_versions)].filter((patched) => compareVersions(patched, version) > 0).sort(compareVersions);
}

/**
 * The lowest patched version above the installed one, of the matched records, that Wordfence lists as vulnerable in
 * no record at all (informational records aside, as in matching), or null when none is.
 * @param {Match[]} matches
 * @param {string[][]} above  `patchedAbove` of each match.
 * @param {WordfenceFeed} feed
 * @param {'core'|'plugin'|'theme'} kind
 * @param {string} slug
 * @returns {string|null}
 */
function fixedBy(matches, above, feed, kind, slug) {
  if (matches.length === 0 || above.some((versions) => versions.length === 0)) return null;
  const candidates = [...new Set(above.flat())].sort(compareVersions);
  return candidates.find((candidate) => vulnerabilitiesOf(feed, kind, slug, candidate).length === 0) ?? null;
}

/**
 * What the detail says to do: update to the version that fixes them all, or which records list no fix above the
 * installed version.
 * @param {{kind: 'core'|'plugin'|'theme', slug: string, version: string}} component
 * @param {Match[]} matches
 * @param {WordfenceFeed} feed
 */
function remedy(component, matches, feed) {
  const above = matches.map(({ software }) => patchedAbove(software, component.version));
  const fixed = fixedBy(matches, above, feed, component.kind, component.slug);
  if (fixed !== null) return `Update to a patched version: ${fixed} is the lowest one listed for ${matches.length === 1 ? 'it' : 'them'} that Wordfence does not list as vulnerable.`;
  const unfixed = above.filter((versions) => versions.length === 0).length;
  const page = (/** @type {number} */ n) => (n === 1 ? 'see its page on Wordfence for what to do' : 'see Wordfence\'s page of each for what to do');
  if (unfixed === 0) return `Every patched version above ${component.version} listed for ${matches.length === 1 ? 'it' : 'them'} is itself listed as vulnerable: ${page(matches.length)}.`;
  const which = matches.length === 1 ? 'it' : unfixed === matches.length ? 'any of them' : unfixed === 1 ? 'one of them' : `${unfixed} of them`;
  const action = component.kind === 'core' ? page(unfixed) : `if no later release fixes ${unfixed === 1 ? 'it' : 'them'}, replace the ${component.kind}`;
  const others = unfixed < matches.length ? `; for the other${matches.length - unfixed === 1 ? '' : 's'}, update to a patched version` : '';
  return `Wordfence lists no patched version above ${component.version} for ${which}: ${action}${others}.`;
}

/**
 * How a record's patched versions read in evidence: those above the installed version, lowest first.
 * @param {Match['software']} software
 * @param {string} version
 */
function patchedText(software, version) {
  if (software.patched_versions.length === 0) return 'no patched version listed';
  const above = patchedAbove(software, version);
  return above.length === 0 ? `no patched version above ${version} listed` : above.slice(0, MAX_PATCHED).join(', ');
}

/**
 * The evidence of a vulnerable component.
 * @param {{kind: 'core'|'plugin'|'theme', slug: string, version: string, source: string, url: string, base?: string, other_bases?: string[]}} component
 * @param {Match[]} matches
 * @param {WordfenceFeed} feed
 */
function vulnerableResult(component, matches, feed) {
  const severity = highest(matches);
  const top = [...matches].sort((a, b) => SEVERITIES.indexOf(severityOfCvss(a.record.cvss)) - SEVERITIES.indexOf(severityOfCvss(b.record.cvss)));
  const listed = top.slice(0, MAX_LISTED).map(({ record, software, range }) => ({
    title: clip(record.title),
    cve: record.cve,
    cvss: record.cvss === null || record.cvss.score === null ? null : `${record.cvss.score}${record.cvss.rating ? ` (${record.cvss.rating})` : ''}`,
    affected: rangeText(range),
    patched: patchedText(software, component.version),
    link: record.link,
  }));
  /** @type {Map<string, import('../../types.js').WordfenceCopyright>} */
  const copyrights = new Map();
  for (const { record } of top.slice(0, MAX_LISTED)) {
    for (const entry of record.copyright) copyrights.set(JSON.stringify([entry.notice, entry.license, entry.license_url]), entry);
  }
  const copyright = [...copyrights.values()];
  const name = component.kind === 'core' ? 'WordPress' : `the ${component.kind} "${component.slug}"`;
  const count = matches.length === 1 ? 'one vulnerability' : `${matches.length} vulnerabilities`;
  return {
    status: /** @type {const} */ ('fail'),
    url: component.url,
    selector: `${component.kind}:${component.slug}`,
    severity,
    evidence: {
      observed: {
        kind: component.kind, slug: component.slug, version: component.version, version_from: component.source, ...installOf(component),
        vulnerabilities: listed, listed: matches.length, data: `Wordfence Intelligence, downloaded ${feed.downloaded_at.slice(0, 10)}`, copyright,
      },
      expected: 'An installed version that Wordfence does not list as vulnerable',
      detail: `Version ${component.version} of ${name}, read from ${component.source}, is an installed version that Wordfence lists as vulnerable: ${count}, the most severe rated ${severity}. ` +
        remedy(component, matches, feed),
      limit: LIMITS_BY_KIND[component.kind],
    },
  };
}

/**
 * The plugins or themes whose version was read, with the address it was read from.
 * @param {CheckContext} ctx
 * @param {'plugin'|'theme'} kind
 * @returns {ComponentVersion[]}
 */
function readComponents(ctx, kind) {
  const data = ctx.wordpress;
  if (!data?.feed) return [];
  return detection(ctx).components
    .filter((component) => component.kind === kind)
    .map((component) => data.versions.get(`${kind}:${component.slug}`))
    .filter((read) => read !== undefined && read.version !== null)
    .map((read) => /** @type {ComponentVersion} */ (read));
}

/**
 * @param {'plugin'|'theme'} kind
 * @returns {(ctx: CheckContext) => CheckResult[]}
 */
function componentRun(kind) {
  return (ctx) => {
    const feed = /** @type {WordfenceFeed} */ (ctx.wordpress?.feed);
    const found = detection(ctx).components;
    return readComponents(ctx, kind).map((read) => {
      const version = /** @type {string} */ (read.version);
      const matches = vulnerabilitiesOf(feed, kind, read.slug, version);
      if (matches.length === 0) return { status: 'pass', url: read.url, selector: `${kind}:${read.slug}` };
      const seen = found.find((component) => component.kind === kind && component.slug === read.slug);
      return vulnerableResult({ kind, slug: read.slug, version, source: SOURCES[kind], url: read.url, base: seen?.base, other_bases: seen?.other_bases }, matches, feed);
    });
  };
}

const COMMON = Object.freeze({
  module: /** @type {const} */ ('security'),
  engine: /** @type {const} */ ('code'),
  confidence: /** @type {const} */ ('likely'),
  scope: /** @type {const} */ ('site'),
  requires: ['wordpress_feed'],
  doc_ref: WORDFENCE_DOC,
  last_verified: VERIFIED,
  score_group: /** @type {const} */ ('security_wordpress'),
});

const SCORED = 'Severity follows the CVSS rating of the most severe matching record (critical, high, medium or low; medium without a rating). ' +
  'Wordfence Intelligence\'s feed is downloaded with your own free key and matched on this machine; nothing about the site is sent to Wordfence.';

/** @type {CheckDef} */
const coreVulnerable = {
  ...COMMON,
  id: 'security.wordpress.core_vulnerable',
  title: 'WordPress version listed as vulnerable',
  description: `Compares the WordPress version the pages name (the generator tag, else the one ver= that at least two of WordPress's own files under /wp-includes/ carry; bundled libraries and editor packages, which carry versions of their own, are left out) with the WordPress core records of Wordfence Intelligence. ${SCORED}`,
  severity: 'critical',
  weight: 5,
  impact: 3,
  effort: 1,
  recommendation: 'Update WordPress to the newest release (Dashboard → Updates), after a backup. This is an installed version that Wordfence lists as vulnerable; it does not mean the site was hacked.',
  run(ctx) {
    const feed = ctx.wordpress?.feed;
    const core = detection(ctx).core;
    if (!feed || core === null) return [];
    const selector = 'core:wordpress';
    const matches = vulnerabilitiesOf(feed, 'core', 'wordpress', core.version);
    if (matches.length === 0) return [{ status: 'pass', url: core.page, selector }];
    return [vulnerableResult({ kind: 'core', slug: 'wordpress', version: core.version, source: SOURCES[core.source], url: core.page }, matches, feed)];
  },
};

/** @type {CheckDef} */
const pluginVulnerable = {
  ...COMMON,
  id: 'security.wordpress.plugin_vulnerable',
  title: 'WordPress plugin version listed as vulnerable',
  description: `For each plugin the pages load files from on the site itself, reads the version from its readme.txt ("Stable tag") and compares it with the plugin records of Wordfence Intelligence. ${SCORED}`,
  severity: 'critical',
  weight: 5,
  impact: 3,
  effort: 1,
  recommendation: 'Check the installed version in the dashboard (Plugins), then update the plugin to a patched version, after a backup. When Wordfence lists no patched version, deactivate and replace the plugin. This is an installed version that Wordfence lists as vulnerable; it does not mean the site was hacked.',
  run: componentRun('plugin'),
};

/** @type {CheckDef} */
const themeVulnerable = {
  ...COMMON,
  id: 'security.wordpress.theme_vulnerable',
  title: 'WordPress theme version listed as vulnerable',
  description: `For each theme the pages load files from on the site itself, reads the version from its style.css ("Version") and compares it with the theme records of Wordfence Intelligence. ${SCORED}`,
  severity: 'critical',
  weight: 5,
  impact: 3,
  effort: 1,
  recommendation: 'Update the theme to a patched version (Appearance → Themes), after a backup; a child theme keeps your changes. When Wordfence lists no patched version, replace the theme. This is an installed version that Wordfence lists as vulnerable; it does not mean the site was hacked.',
  run: componentRun('theme'),
};

/** Why a component's version is unknown, in words. */
const OUTCOMES = Object.freeze({
  no_version: 'the file names no version (or names "trunk")',
  not_found: 'the file is not there',
  disallowed: 'robots.txt does not allow the crawler to request it',
  unverifiable: 'the request got no usable answer',
  not_requested: 'it was not requested',
});

/** @type {CheckDef} */
const versionUnknown = {
  ...COMMON,
  id: 'security.wordpress.version_unknown',
  title: 'WordPress component whose version could not be read',
  description: 'Lists WordPress itself, and each plugin and theme the pages load files from on the site, when its version could not be read, so it was not compared with Wordfence Intelligence. Information only: hiding a version is not a fault.',
  severity: 'info',
  weight: 0,
  impact: 1,
  effort: 1,
  recommendation: 'Check the versions in the dashboard (Dashboard → Updates, Plugins, Appearance → Themes) and update what has an update.',
  run(ctx) {
    const data = ctx.wordpress;
    const found = detection(ctx);
    if (!data?.feed || !found.wordpress) return [];
    /** @type {CheckResult[]} */
    const results = [];
    const corePage = /** @type {string} */ (found.core_page);
    if (found.core !== null) results.push({ status: 'pass', url: corePage, selector: 'core:wordpress' });
    else {
      results.push({
        status: 'fail', url: corePage, selector: 'core:wordpress',
        evidence: {
          observed: { kind: 'core', slug: 'wordpress', version: null },
          expected: 'A version the pages name',
          detail: 'No page names the WordPress version in a generator tag, and WordPress\'s own files under /wp-includes/ do not carry one ver= value on at least two files, so WordPress itself was not compared.',
        },
      });
    }
    for (const component of found.components) {
      const key = `${component.kind}:${component.slug}`;
      const read = data.versions.get(key);
      const url = read?.url ?? versionFileUrl(new URL(ctx.site.origin).origin, component);
      if (read !== undefined && read.version !== null) {
        results.push({ status: 'pass', url, selector: key });
        continue;
      }
      const outcome = read?.outcome ?? 'not_requested';
      const why = read === undefined
        ? data.versions_reason ?? OUTCOMES.not_requested
        : read.reason ?? OUTCOMES[/** @type {keyof typeof OUTCOMES} */ (outcome)] ?? outcome;
      results.push({
        status: 'fail', url, selector: key,
        evidence: {
          observed: { kind: component.kind, slug: component.slug, version: null, outcome, pages: component.pages, ...installOf(component) },
          expected: `A version in ${component.kind === 'plugin' ? 'readme.txt' : 'style.css'}`,
          detail: clip(`The ${component.kind} "${component.slug}" was not compared with Wordfence Intelligence: ${why}.`),
        },
      });
    }
    return results;
  },
};

/** The WordPress vulnerability checks. */
export const wordpressChecks = [coreVulnerable, pluginVulnerable, themeVulnerable, versionUnknown];
