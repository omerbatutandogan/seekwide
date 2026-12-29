// What a page's markup says about the WordPress install that serves it (security module): the version the generator
// tag names, the `ver=` of WordPress's own files under /wp-includes/, and the plugins and themes whose files the page
// loads from /wp-content/plugins/<slug>/ and /wp-content/themes/<slug>/, each also under the folder WordPress is
// installed in ("/tr/wp-content/..."). Pure, constant work per element. Which of
// these are on the audited site is decided later, with the crawl's site identity (checks/security/wordpress-detect.js).

/** @import { DomNode } from './dom.js' */
/** @import { WordPressPageRecord } from '../types.js' */

import { cleanVersion } from '../util/php-version.js';
import { clip } from '../util/strings.js';
import { parseUrl } from '../util/url.js';
import { attr } from './dom.js';

/** Plugins and themes kept per page, and distinct origins and `ver=` values of core files. */
export const MAX_COMPONENTS = 100;
export const MAX_CORE_VERSIONS = 20;
/** A slug as WordPress.org writes them, and as a folder name can be: letters, digits, `-`, `_` and `.`. */
export const SLUG = /^[a-z0-9][a-z0-9._-]{0,99}$/;
const COMPONENT_PATH = /^\/wp-content\/(plugins|themes)\/([^/]+)\//;
const CORE_FILE = /^\/wp-includes\//;
/**
 * Files under /wp-includes/ whose `ver=` is not WordPress's version: the bundled libraries carry their own (jQuery,
 * Underscore, Backbone, imagesLoaded, Masonry, MediaElement, TinyMCE, the polyfills and the other vendor files), and the
 * block editor's packages under js/dist/ carry a hash of their content.
 */
const NOT_CORE_VERSION = new RegExp('^/wp-includes/js/(?:dist/|jquery/|underscore|backbone|imagesloaded|masonry|hoverintent|hoverIntent|' +
  'mediaelement/|tinymce/|plupload/|codemirror/|jcrop/|crop/|thickbox/|swfobject|clipboard|twemoji|json2|zxcvbn|colorpicker|' +
  'tw-sack|wp-polyfill|polyfill|regenerator-runtime|react|lodash|moment)', 'i');
/** A WordPress release as it names itself: "6.4", "6.4.2", "6.5-RC1", "6.5-beta2". A hash or another library's version does not fit. */
const RELEASE = /^\d{1,2}\.\d{1,2}(?:\.\d{1,3})?(?:-(?:alpha|beta|RC)\d{0,3}(?:-\d{1,8})?)?$/i;
const GENERATOR = /^wordpress\s+(\S+)/i;

/** @param {string|null|undefined} value @returns {string|null} The value when it names a WordPress release. */
function releaseOf(value) {
  const version = cleanVersion(value);
  return version !== null && RELEASE.test(version) ? version : null;
}
/** The attribute that names a file, by element. */
/** A segment of the folder WordPress is installed in ("/tr"): no `%`, never `.` or `..`. */
const BASE_SEGMENT = /^[A-Za-z0-9._~-]+$/;
const MAX_BASE_SEGMENTS = 5;

/**
 * The folder WordPress is installed in and the rest of the path, from the first `/wp-content/` or `/wp-includes/`;
 * null when the path has neither, or when the folder before it is not one an install can have (more than 5 segments,
 * an empty segment, `.`, `..`, or any character outside letters, digits and `._~-`, so nothing percent-encoded).
 * @param {string} pathname
 * @returns {{base: string, rest: string}|null}
 */
export function installPath(pathname) {
  const at = [pathname.indexOf('/wp-content/'), pathname.indexOf('/wp-includes/')].filter((index) => index >= 0);
  if (at.length === 0) return null;
  const index = Math.min(...at);
  const base = pathname.slice(0, index);
  if (base !== '') {
    const segments = base.split('/').slice(1);
    if (!base.startsWith('/') || segments.length > MAX_BASE_SEGMENTS
      || segments.some((segment) => !BASE_SEGMENT.test(segment) || segment === '.' || segment === '..')) return null;
  }
  return { base, rest: pathname.slice(index) };
}

const URL_ATTRIBUTE = new Map([['script', 'src'], ['link', 'href'], ['img', 'src']]);

/**
 * @typedef {Object} WordPressState
 * @property {string|null} generator
 * @property {Map<string, {origin: string, base: string, path: string, version: string|null}>} coreFiles  The `ver=` of core
 *   files, by origin, path and version.
 * @property {Map<string, {kind: 'plugin'|'theme', slug: string, origin: string, base: string}>} components  By kind, slug,
 *   origin and install folder.
 */

/** @returns {WordPressState} */
export function wordpressState() {
  return { generator: null, coreFiles: new Map(), components: new Map() };
}

/**
 * Read one HTML element.
 * @param {DomNode} node
 * @param {string} baseUrl
 * @param {WordPressState} state
 */
export function visitWordpress(node, baseUrl, state) {
  const tag = /** @type {string} */ (node.tagName);
  if (tag === 'meta') {
    if (state.generator !== null || attr(node, 'name')?.trim().toLowerCase() !== 'generator') return;
    const match = GENERATOR.exec((attr(node, 'content') ?? '').trim());
    const version = match === null ? null : releaseOf(match[1]);
    if (version !== null) state.generator = version;
    return;
  }
  const name = URL_ATTRIBUTE.get(tag);
  const raw = name === undefined ? null : attr(node, name);
  if (raw === null || raw.trim() === '') return;
  const url = parseUrl(raw.trim(), baseUrl);
  if (url === null || (url.protocol !== 'https:' && url.protocol !== 'http:')) return;
  // The URL parser turns an encoded dot segment into a real one; a folder written that way is not trusted.
  const cut = raw.search(/\/wp-(?:content|includes)\//);
  if (/%2e/i.test(cut < 0 ? raw : raw.slice(0, cut))) return;
  const install = installPath(url.pathname);
  if (install === null) return;
  const { base, rest } = install;
  if (CORE_FILE.test(rest)) {
    const version = NOT_CORE_VERSION.test(rest) ? null : releaseOf(url.searchParams.get('ver'));
    const key = `${url.origin}\u0000${url.pathname}\u0000${version ?? ''}`;
    if (!state.coreFiles.has(key) && state.coreFiles.size < MAX_CORE_VERSIONS) state.coreFiles.set(key, { origin: url.origin, base, path: clip(url.pathname, 300), version });
    return;
  }
  const found = COMPONENT_PATH.exec(rest);
  if (found === null) return;
  let slug;
  try {
    slug = decodeURIComponent(found[2]).toLowerCase();
  } catch {
    return;
  }
  if (!SLUG.test(slug)) return;
  const kind = found[1] === 'plugins' ? 'plugin' : 'theme';
  const key = `${kind}\u0000${slug}\u0000${url.origin}\u0000${base}`;
  if (!state.components.has(key) && state.components.size < MAX_COMPONENTS) state.components.set(key, { kind, slug, origin: url.origin, base });
}

/** @returns {WordPressPageRecord} A page that says nothing about WordPress. */
export function emptyWordpress() {
  return { generator: null, core_files: [], components: [] };
}

/**
 * What the page says, in a stable order.
 * @param {WordPressState} state
 * @returns {WordPressPageRecord}
 */
export function wordpressRecord(state) {
  return {
    generator: state.generator,
    core_files: [...state.coreFiles.values()],
    components: [...state.components.values()],
  };
}
