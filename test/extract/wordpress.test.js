import assert from 'node:assert/strict';
import { test } from 'node:test';

import { detectWordpress, versionFileUrl } from '../../plugin/server/src/checks/security/wordpress-detect.js';
import { extractHtml } from '../../plugin/server/src/extract/html.js';
import { SITE, makeCrawl, makePage } from '../helpers/factories.js';

/** @param {string} html @param {string} [url] */
const read = (html, url = `${SITE}/`) => extractHtml(html, { responseUrl: url, siteHost: 'example.test', includeSubdomains: false }).wordpress;

const PAGE = `<!doctype html><html><head>
<meta name="generator" content="WordPress 6.4.2">
<meta name="generator" content="WooCommerce 8.5.1">
<link rel="stylesheet" href="/wp-includes/css/dist/block-library/style.min.css?ver=6.4.2">
<script src="/wp-includes/js/jquery/jquery.min.js?ver=3.7.1"></script>
<link rel="stylesheet" href="/wp-content/plugins/contact-form-7/includes/css/styles.css?ver=5.8.4">
<link rel="stylesheet" href="https://www.example.test/wp-content/themes/Twenty-Twenty/style.css?ver=1.0">
<script src="https://cdn.other.test/wp-content/plugins/elementor/assets/js/frontend.js"></script>
</head><body><img src="/wp-content/plugins/contact-form-7/x.png"><img src="/wp-content/plugins/%2e%2e/x.png"></body></html>`;

test('the markup gives the generator version, the ver= of core files without jQuery\'s, and plugins and themes with their origin', () => {
  assert.deepEqual(read(PAGE), {
    generator: '6.4.2',
    core_files: [
      { origin: SITE, base: '', path: '/wp-includes/css/dist/block-library/style.min.css', version: '6.4.2' },
      { origin: SITE, base: '', path: '/wp-includes/js/jquery/jquery.min.js', version: null },
    ],
    components: [
      { kind: 'plugin', slug: 'contact-form-7', origin: SITE, base: '' },
      { kind: 'theme', slug: 'twenty-twenty', origin: 'https://www.example.test', base: '' },
      { kind: 'plugin', slug: 'elementor', origin: 'https://cdn.other.test', base: '' },
    ],
  });
  assert.deepEqual(read('<title>Plain</title>'), { generator: null, core_files: [], components: [] });
  assert.equal(read('<meta name="generator" content="WordPress">').generator, null, 'a generator without a version names none');
});

/** @param {Partial<import('../../plugin/server/src/types.js').PageRecord>[]} pages @param {object} [extra] */
const crawlOf = (pages, extra = {}) => makeCrawl({ pages: pages.map((page, i) => makePage({ url: `${SITE}/${i}`, ...page })), ...extra });

test('only the site\'s own host counts: a CDN, another site and a subdomain are left out', () => {
  const found = detectWordpress(crawlOf([{ wordpress: read(PAGE), platform_signs: ['wordpress.generator'] }]));
  assert.equal(found.wordpress, true);
  assert.deepEqual(found.core, { version: '6.4.2', source: 'generator', page: `${SITE}/0` });
  assert.deepEqual(found.components.map((c) => `${c.kind}:${c.slug}`), ['theme:twenty-twenty', 'plugin:contact-form-7'], 'elementor on cdn.other.test is not the site');
  const offSite = detectWordpress(crawlOf([{ wordpress: { generator: null, core_files: [{ origin: 'https://blog.example.test', version: '6.1' }], components: [{ kind: 'plugin', slug: 'akismet', origin: 'https://other.test' }] } }]));
  assert.equal(offSite.wordpress, false);
  assert.deepEqual(offSite.components, []);
});

test('without a generator, the ver= of core files counts only when at least two distinct files agree', () => {
  const core = (/** @type {[string, string][]} */ files) => detectWordpress(crawlOf(files.map(([path, version]) => ({ wordpress: { generator: null, core_files: [{ origin: SITE, path, version }], components: [] } })))).core;
  assert.deepEqual(core([['/wp-includes/a.css', '6.5'], ['/wp-includes/b.js', '6.5']]), { version: '6.5', source: 'core_files', page: `${SITE}/0` });
  assert.equal(core([['/wp-includes/a.css', '6.5'], ['/wp-includes/a.css', '6.5']]), null, 'one file on two pages is one file');
  assert.equal(core([['/wp-includes/a.css', '6.5'], ['/wp-includes/b.js', '6.4.3']]), null, 'files that disagree give none');
  // A crawl recorded before paths were kept never gives a version from ver=.
  const old = detectWordpress(crawlOf([{ wordpress: { generator: null, core_files: [{ origin: SITE, version: '6.5' }], components: [] } }]));
  assert.equal(old.core, null);
});

test('bundled libraries, editor packages and hash-like values never give WordPress\'s version', () => {
  const files = read(`<html><head>
<script src="/wp-includes/js/dist/vendor/react.min.js?ver=18.2.0"></script>
<script src="/wp-includes/js/dist/hooks.min.js?ver=c6aec9a8d4e5a5d543a1"></script>
<script src="/wp-includes/js/dist/i18n.min.js?ver=7701b0c3857f914212ef"></script>
<script src="/wp-includes/js/jquery/jquery-migrate.min.js?ver=3.4.1"></script>
<script src="/wp-includes/js/underscore.min.js?ver=1.13.4"></script>
<script src="/wp-includes/js/imagesloaded.min.js?ver=5.0.0"></script>
<script src="/wp-includes/js/masonry.min.js?ver=4.2.2"></script>
<script src="/wp-includes/js/dist/vendor/wp-polyfill.min.js?ver=3.15.0"></script>
<script src="/wp-includes/js/wp-embed.min.js?ver=3a8fbb5a1c"></script>
</head></html>`).core_files;
  assert.ok(files.length > 0);
  assert.deepEqual(files.map((file) => file.version), files.map(() => null));
  assert.equal(read('<meta name="generator" content="WordPress 1a2b3c4d">').generator, null, 'a hash is not a release');
  assert.equal(read('<meta name="generator" content="WordPress 6.5-RC1">').generator, '6.5-RC1');
  const crawl = crawlOf([{ wordpress: read(`<html><head><script src="/wp-includes/js/dist/vendor/react.min.js?ver=18.2.0"></script>
<script src="/wp-includes/js/dist/vendor/react-dom.min.js?ver=18.2.0"></script><link rel="stylesheet" href="/wp-includes/css/dashicons.min.css?ver=6.5.2"></head></html>`) }]);
  assert.equal(detectWordpress(crawl).core, null, 'two vendor files agreeing on 18.2.0 do not make a version');
  const own = crawlOf([{ wordpress: read(`<html><head><link rel="stylesheet" href="/wp-includes/css/dashicons.min.css?ver=6.5.2">
<script src="/wp-includes/js/wp-emoji-release.min.js?ver=6.5.2"></script><script src="/wp-includes/js/jquery/jquery.min.js?ver=3.7.1"></script></head></html>`) }]);
  assert.deepEqual(detectWordpress(own).core, { version: '6.5.2', source: 'core_files', page: `${SITE}/0` });
});

test('components are ordered themes first, then by pages, and a version file is on the site\'s origin', () => {
  const plugin = (/** @type {string} */ slug) => ({ kind: /** @type {const} */ ('plugin'), slug, origin: SITE });
  const found = detectWordpress(crawlOf([
    { wordpress: { generator: null, core_files: [], components: [plugin('b'), plugin('a')] } },
    { wordpress: { generator: null, core_files: [], components: [plugin('a'), { kind: 'theme', slug: 't', origin: SITE }] } },
  ]));
  assert.deepEqual(found.components.map((c) => [c.slug, c.pages]), [['t', 1], ['a', 2], ['b', 1]]);
  assert.equal(found.core, null);
  assert.equal(versionFileUrl(SITE, { kind: 'plugin', slug: 'a' }), `${SITE}/wp-content/plugins/a/readme.txt`);
  assert.equal(versionFileUrl(SITE, { kind: 'theme', slug: 't' }), `${SITE}/wp-content/themes/t/style.css`);
});

test('a local crawl counts only its own origin', () => {
  const local = 'http://localhost:8080';
  const found = detectWordpress(makeCrawl({
    site_origin: local, site_host: 'localhost:8080', options: { max_pages: 25, rate_per_sec: 1, include_subdomains: false, local: true },
    pages: [makePage({ url: `${local}/`, wordpress: { generator: null, core_files: [], components: [{ kind: 'plugin', slug: 'a', origin: local }, { kind: 'plugin', slug: 'b', origin: 'http://localhost:9090' }] } })],
  }));
  assert.deepEqual(found.components.map((c) => c.slug), ['a']);
});

test('a crawl made before the reading is not WordPress unless its platform signs say so', () => {
  const old = (/** @type {string[]} */ signs) => detectWordpress(crawlOf([{ wordpress: undefined, platform_signs: signs }]));
  assert.equal(old([]).recorded, true);
  assert.equal(old([]).wordpress, false);
  assert.equal(old(['wordpress.paths']).recorded, false);
});

const TR = 'https://w3.example.test';
/** @param {string} html */
const readTr = (html) => extractHtml(html, { responseUrl: `${TR}/tr/`, siteHost: 'w3.example.test', includeSubdomains: false }).wordpress;

test('WordPress installed in a subfolder: plugins and a theme under /tr/wp-content/ are found, with their folder', () => {
  const reading = readTr(`<html><head>
<link rel="stylesheet" href="/tr/wp-content/plugins/tablepress/css/build/default.css?ver=2.4">
<script src="https://w3.example.test/tr/wp-content/plugins/incluaccess/js/app.js"></script>
<link rel="stylesheet" href="wp-content/themes/capital/style.css?ver=1.2">
<link rel="stylesheet" href="/tr/wp-includes/css/dashicons.min.css?ver=6.5.2">
<script src="/tr/wp-includes/js/wp-emoji-release.min.js?ver=6.5.2"></script>
<script src="/tr/wp-includes/js/jquery/jquery.min.js?ver=3.7.1"></script>
</head></html>`);
  assert.deepEqual(reading.components, [
    { kind: 'plugin', slug: 'tablepress', origin: TR, base: '/tr' },
    { kind: 'plugin', slug: 'incluaccess', origin: TR, base: '/tr' },
    { kind: 'theme', slug: 'capital', origin: TR, base: '/tr' },
  ]);
  assert.deepEqual(reading.core_files.map((file) => [file.base, file.version]), [['/tr', '6.5.2'], ['/tr', '6.5.2'], ['/tr', null]], 'jQuery under the folder is still left out');
  const found = detectWordpress(makeCrawl({ site_origin: TR, site_host: 'w3.example.test', pages: [makePage({ url: `${TR}/tr/`, wordpress: reading })] }));
  assert.deepEqual(found.components.map((c) => [c.kind, c.slug, c.base]), [['theme', 'capital', '/tr'], ['plugin', 'incluaccess', '/tr'], ['plugin', 'tablepress', '/tr']]);
  assert.deepEqual(found.core, { version: '6.5.2', source: 'core_files', page: `${TR}/tr/` }, 'two core files under /tr agree');
  assert.equal(versionFileUrl(TR, { kind: 'plugin', slug: 'tablepress', base: '/tr' }), `${TR}/tr/wp-content/plugins/tablepress/readme.txt`);
  assert.equal(versionFileUrl(TR, { kind: 'theme', slug: 'capital', base: '/tr' }), `${TR}/tr/wp-content/themes/capital/style.css`);
  assert.equal(versionFileUrl(TR, { kind: 'theme', slug: 'capital', base: '/../x' }), `${TR}/wp-content/themes/capital/style.css`, 'a base no reading could hold is not used');
});

test('a folder an install cannot have is ignored: .., %2e, more than five segments, an empty segment', () => {
  for (const path of ['/a/%2e%2e/wp-content/plugins/x/a.js', '/%2e/wp-content/plugins/x/a.js', '/a/b/c/d/e/f/wp-content/plugins/x/a.js', '/a//wp-content/plugins/x/a.js', '/t%20r/wp-content/plugins/x/a.js']) {
    assert.deepEqual(readTr(`<script src="${path}"></script>`).components, [], path);
  }
  assert.deepEqual(readTr('<script src="/tr/../wp-content/plugins/x/a.js"></script>').components, [{ kind: 'plugin', slug: 'x', origin: TR, base: '' }], 'a resolved .. is the root');
  assert.deepEqual(readTr('<script src="/a/b/c/d/e/wp-content/plugins/x/a.js"></script>').components, [{ kind: 'plugin', slug: 'x', origin: TR, base: '/a/b/c/d/e' }], 'five segments are allowed');
});

test('the same slug under two folders is read at the first, and an old reading without a folder is the root', () => {
  const plugin = (/** @type {string|undefined} */ base) => ({ kind: /** @type {const} */ ('plugin'), slug: 'tablepress', origin: SITE, ...(base === undefined ? {} : { base }) });
  const found = detectWordpress(crawlOf([
    { wordpress: { generator: null, core_files: [], components: [plugin('/tr')] } },
    { wordpress: { generator: null, core_files: [], components: [plugin('/en'), plugin('/tr')] } },
  ]));
  assert.deepEqual(found.components.map((c) => [c.slug, c.base, c.other_bases, c.pages]), [['tablepress', '/tr', ['/en'], 2]]);
  const old = detectWordpress(crawlOf([{ wordpress: { generator: null, core_files: [{ origin: SITE, path: '/wp-includes/a.css', version: '6.5' }, { origin: SITE, path: '/wp-includes/b.js', version: '6.5' }], components: [plugin(undefined)] } }]));
  assert.deepEqual(old.components.map((c) => [c.slug, c.base]), [['tablepress', '']]);
  assert.equal(old.core?.version, '6.5');
  const planted = detectWordpress(crawlOf([{ wordpress: { generator: null, core_files: [], components: [plugin('/../../etc')] } }]));
  assert.equal(planted.components[0].base, '', 'a folder a damaged crawl file names is not used');
  const pathSlug = detectWordpress(crawlOf([{ wordpress: { generator: null, core_files: [], components: [
    { kind: 'plugin', slug: '../../wp-admin/x', origin: SITE, base: '' }, { kind: 'theme', slug: 'a/b', origin: SITE, base: '' }, { kind: 'plugin', slug: 'ok-one', origin: SITE, base: '' },
  ] } }]));
  assert.deepEqual(pathSlug.components.map((c) => c.slug), ['ok-one'], 'a slug a damaged crawl file names is checked again before it can reach an address');
  // Two files that agree but sit in different folders are one file each: no version.
  const split = detectWordpress(crawlOf([{ wordpress: { generator: null, core_files: [{ origin: SITE, base: '/tr', path: '/tr/wp-includes/a.css', version: '6.5' }, { origin: SITE, base: '/en', path: '/en/wp-includes/b.js', version: '6.5' }], components: [] } }]));
  assert.equal(split.core, null);
});
