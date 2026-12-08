// Which WordPress install, plugins and themes the crawled pages show on the audited site itself (security module).
// Pure. audit_run reads it to choose the files it requests; the checks read it to know their units.

/** @import { CrawlResult, PageRecord } from '../../types.js' */

import { isInternalUrl } from '../../util/site-identity.js';

/** Plugins and themes whose version file is requested in one audit, at most. */
export const MAX_VERSION_READS = 30;

/**
 * @typedef {Object} DetectedComponent
 * @property {'plugin'|'theme'} kind
 * @property {string} slug
 * @property {number} pages        The html pages that load a file of it from the site.
 * @property {string} first_page   The first of them, in crawl order.
 */

/**
 * @typedef {Object} DetectedCore
 * @property {string} version
 * @property {'generator'|'core_files'} source  The generator tag, or the `ver=` every core file of the site carries.
 * @property {string} page          The first page that says it.
 */

/**
 * @typedef {Object} WordPressDetection
 * @property {boolean} recorded     The crawl's html pages carry the WordPress reading (rule set 0.3.0 and later), or the
 *   crawl is older and its platform signs show no WordPress.
 * @property {boolean} wordpress    A page names WordPress in its generator tag, or loads a file from /wp-includes/ or
 *   /wp-content/plugins/ or /wp-content/themes/ on the site itself.
 * @property {DetectedCore|null} core  The WordPress version, when the pages say it and agree.
 * @property {string|null} core_page  The first page that shows WordPress; null when none does.
 * @property {DetectedComponent[]} components  Plugins and themes on the site, themes first, then by pages (most first) and slug.
 */

/** @param {PageRecord} page */
const hasReading = (page) => page.wordpress !== undefined && page.wordpress !== null && typeof page.wordpress === 'object'
  && Array.isArray(page.wordpress.components) && Array.isArray(page.wordpress.core_files);

/**
 * What the crawl's html pages show of a WordPress install on the audited site. Files on other hosts (a CDN, another
 * site's plugin, a subdomain, which can be another install) are left out: their version file would be requested from a
 * host that is not the site. The site is its host with or without `www.`, on its port; for a crawl of a site on this
 * machine, its own origin. A generator version wins over `ver=`; `ver=` counts only when
 * every core file of the site that carries a version carries the same one, and at least two distinct core files do.
 * @param {CrawlResult} crawl
 * @returns {WordPressDetection}
 */
export function detectWordpress(crawl) {
  const local = crawl.options.local === true;
  const siteOrigin = new URL(crawl.site_origin).origin;
  /** @param {string} origin */
  const onSite = (origin) => (local ? origin === siteOrigin : isInternalUrl(`${origin}/`, crawl.site_host, false));
  const html = crawl.pages.filter((page) => page.status === 200 && page.is_html);
  const pages = html.filter(hasReading);
  // A crawl made before rule set 0.3.0 lacks the reading; it matters only when its platform signs (0.13.0) name WordPress.
  const recorded = pages.length > 0 || !html.some((page) => (page.platform_signs ?? []).some((sign) => sign.startsWith('wordpress.')));
  /** @type {Map<string, DetectedComponent>} */
  const components = new Map();
  /** @type {DetectedCore|null} */
  let generator = null;
  /** @type {Set<string>} */
  const coreVersions = new Set();
  /** @type {Set<string>} */
  const corePaths = new Set();
  /** @type {string|null} */
  let coreFilesPage = null;
  /** @type {string|null} */
  let firstPage = null;
  for (const page of pages) {
    const reading = /** @type {import('../../types.js').WordPressPageRecord} */ (page.wordpress);
    const named = (page.platform_signs ?? []).includes('wordpress.generator') || reading.generator !== null;
    const coreFiles = reading.core_files.filter((file) => typeof file?.origin === 'string' && onSite(file.origin));
    const mine = reading.components.filter((entry) => typeof entry?.origin === 'string' && typeof entry.slug === 'string'
      && (entry.kind === 'plugin' || entry.kind === 'theme') && onSite(entry.origin));
    if (named || coreFiles.length > 0 || mine.length > 0) firstPage ??= page.url;
    if (generator === null && typeof reading.generator === 'string') generator = { version: reading.generator, source: 'generator', page: page.url };
    for (const file of coreFiles) {
      if (typeof file.version !== 'string') continue;
      coreVersions.add(file.version);
      if (typeof file.path === 'string') corePaths.add(file.path);
      coreFilesPage ??= page.url;
    }
    const seen = new Set();
    for (const { kind, slug } of mine) {
      const key = `${kind}:${slug}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const entry = components.get(key);
      if (entry) entry.pages += 1;
      else components.set(key, { kind, slug, pages: 1, first_page: page.url });
    }
  }
  const core = generator ?? (coreVersions.size === 1 && corePaths.size >= 2 && coreFilesPage !== null
    ? { version: [...coreVersions][0], source: /** @type {const} */ ('core_files'), page: coreFilesPage }
    : null);
  const ordered = [...components.values()].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'theme' ? -1 : 1)
    || b.pages - a.pages || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  return { recorded, wordpress: firstPage !== null, core: firstPage === null ? null : core, core_page: firstPage, components: ordered };
}

/**
 * The address of the file whose header names a component's version: a plugin's readme.txt, a theme's style.css.
 * @param {string} origin
 * @param {{kind: 'plugin'|'theme', slug: string}} component
 * @returns {string}
 */
export function versionFileUrl(origin, { kind, slug }) {
  return kind === 'plugin' ? `${origin}/wp-content/plugins/${slug}/readme.txt` : `${origin}/wp-content/themes/${slug}/style.css`;
}
