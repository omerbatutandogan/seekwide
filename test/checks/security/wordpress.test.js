import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildContext, runChecks } from '../../../plugin/server/src/checks/engine.js';
import { allChecks } from '../../../plugin/server/src/checks/registry.js';
import { rangeIncludes, rangeText, severityOfCvss } from '../../../plugin/server/src/checks/security/wordpress-match.js';
import { SITE, makeCrawl, makePage } from '../../helpers/factories.js';
import { DEFIANT_LICENSE, RECORD, feedOf, record } from '../../helpers/wordfence.js';

/** @import { ComponentVersion, WordPressData } from '../../../plugin/server/src/types.js' */

const range = (/** @type {string} */ from, /** @type {boolean} */ fromInclusive, /** @type {string} */ to, /** @type {boolean} */ toInclusive) => ({ from, from_inclusive: fromInclusive, to, to_inclusive: toInclusive });

test('ranges: inclusive and exclusive bounds, and * on either side, as the feed writes them', () => {
  assert.equal(rangeIncludes(range('*', true, '5.8.3', true), '5.8.3'), true);
  assert.equal(rangeIncludes(range('*', true, '5.8.3', false), '5.8.3'), false);
  assert.equal(rangeIncludes(range('*', true, '5.8.3', true), '5.8.4'), false);
  assert.equal(rangeIncludes(range('*', true, '5.8.3', true), '0.1'), true);
  assert.equal(rangeIncludes(range('2.0', true, '3.0', false), '2.0'), true);
  assert.equal(rangeIncludes(range('2.0', false, '3.0', false), '2.0'), false);
  assert.equal(rangeIncludes(range('2.0', false, '3.0', false), '2.0.1'), true);
  assert.equal(rangeIncludes(range('2.0', true, '*', true), '99'), true);
  assert.equal(rangeIncludes(range('*', true, '*', true), '1.0'), true);
  assert.equal(rangeIncludes(range('6.4', true, '6.4.2', true), '6.4.10'), false, 'numbers, not text: 6.4.10 is newer than 6.4.2');
  assert.equal(rangeText(range('*', true, '5.8.3', true)), '<= 5.8.3');
  assert.equal(rangeText(range('2.0', false, '3.0', false)), '> 2.0, < 3.0');
  assert.equal(rangeText(range('*', true, '*', true)), 'any version');
});

test('severity follows the CVSS rating, else the score bands, else medium', () => {
  assert.equal(severityOfCvss({ score: 9.8, rating: 'Critical' }), 'critical');
  assert.equal(severityOfCvss({ score: 5, rating: 'High' }), 'high', 'the rating wins');
  assert.equal(severityOfCvss({ score: 4.3, rating: null }), 'medium');
  assert.equal(severityOfCvss({ score: 2, rating: null }), 'low');
  assert.equal(severityOfCvss({ score: 0, rating: 'None' }), 'low');
  assert.equal(severityOfCvss(null), 'medium');
});

const CHECKS = allChecks().filter((check) => check.id.startsWith('security.wordpress.'));

/** A WordPress page that loads one plugin and one theme from the site. */
const wordpressPage = (generator = '6.4.2') => makePage({
  url: `${SITE}/`, platform_signs: ['wordpress.generator'],
  wordpress: { generator, core_files: [], components: [{ kind: 'plugin', slug: 'contact-form-7', origin: SITE }, { kind: 'theme', slug: 'astra', origin: SITE }] },
});

/** @param {'plugin'|'theme'} kind @param {string} slug @param {string|null} version @returns {[string, ComponentVersion]} */
const read = (kind, slug, version, outcome = version === null ? 'not_found' : 'read') => [`${kind}:${slug}`, {
  kind, slug, version, outcome: /** @type {any} */ (outcome), reason: null,
  url: `${SITE}/wp-content/${kind}s/${slug}/${kind === 'plugin' ? 'readme.txt' : 'style.css'}`,
}];

const FEED = feedOf([
  RECORD,
  record({ id: 'core-1', type: 'core', slug: 'wordpress', ranges: [['6.4', true, '6.4.2', true]], patched: ['6.4.3'], cvss: { score: 6.4, rating: 'Medium' } }),
  record({ id: 'theme-1', type: 'theme', slug: 'astra', ranges: [['*', true, '4.0', false]], cvss: null }),
]);

/** @param {import('../../../plugin/server/src/types.js').PageRecord[]} pages @param {WordPressData|null} wordpress @param {string} [reason] */
const audit = (pages, wordpress, reason) => runChecks(CHECKS, buildContext(makeCrawl({ pages }), { wordpress, ...(reason ? { wordpressReason: reason } : {}) }), { detectedAt: '2026-12-08T10:00:00.000Z' });

test('an installed version Wordfence lists as vulnerable fails, with the severity of its CVSS rating and the record\'s evidence', () => {
  const result = audit([wordpressPage()], { feed: FEED, versions: new Map([read('plugin', 'contact-form-7', '5.8.3'), read('theme', 'astra', '4.5.2')]), versions_reason: null });
  const byCheck = Object.fromEntries(result.findings.map((finding) => [finding.check_id, finding]));
  const plugin = byCheck['security.wordpress.plugin_vulnerable'];
  assert.equal(plugin.severity, 'critical');
  assert.equal(plugin.url, `${SITE}/wp-content/plugins/contact-form-7/readme.txt`);
  assert.equal(plugin.confidence, 'likely');
  assert.deepEqual(/** @type {any} */ (plugin.evidence.observed).vulnerabilities, [{
    title: RECORD.title, cve: 'CVE-2023-6449', cvss: '9.8 (Critical)', affected: '<= 5.8.3', patched: '5.8.4',
    link: 'https://www.wordfence.com/threat-intel/vulnerabilities/id/abc-123',
  }]);
  assert.equal(/** @type {any} */ (plugin.evidence.observed).version_from, 'the "Stable tag" line of the plugin\'s readme.txt');
  assert.match(String(plugin.evidence.limit), /can differ from the installed version/);
  assert.match(String(plugin.evidence.detail), /an installed version that Wordfence lists as vulnerable/);
  const copyright = /** @type {any} */ (plugin.evidence.observed).copyright;
  assert.deepEqual(copyright.map((/** @type {any} */ entry) => entry.holder), ['defiant', 'mitre']);
  assert.equal(copyright[0].license, DEFIANT_LICENSE, 'the licence is in the saved evidence whole');
  const core = byCheck['security.wordpress.core_vulnerable'];
  assert.equal(core.severity, 'medium', 'lowered from the check\'s critical to the record\'s Medium');
  assert.equal(/** @type {any} */ (core.evidence.observed).version_from, 'the generator tag of the pages');
  assert.equal(byCheck['security.wordpress.theme_vulnerable'], undefined, 'astra 4.5.2 is past the range ending before 4.0');
  for (const finding of result.findings) {
    const words = `${finding.title} ${finding.recommendation} ${finding.evidence.detail}`.replace('it does not mean the site was hacked', '');
    assert.doesNotMatch(words, /hacked|exploited/, 'never says the site was hacked');
  }
  assert.match(plugin.recommendation, /does not mean the site was hacked/);
  assert.deepEqual(result.modules.security_wordpress.count, { passed: 1, of: 3 });
  assert.equal(result.modules.security, undefined, 'the signs of a hack are not mixed in');
});

test('a version outside every range passes, and a range\'s exclusive end is respected', () => {
  const result = audit([wordpressPage('6.4.3')], { feed: FEED, versions: new Map([read('plugin', 'contact-form-7', '5.8.4'), read('theme', 'astra', '4.0')]), versions_reason: null });
  assert.deepEqual(result.findings.filter((finding) => finding.check_id !== 'security.wordpress.version_unknown'), []);
  assert.deepEqual(result.modules.security_wordpress.count, { passed: 3, of: 3 });
});

test('a component whose version could not be read is listed as information, with why', () => {
  const result = audit([wordpressPage(/** @type {any} */ (null))], { feed: FEED, versions: new Map([read('plugin', 'contact-form-7', null, 'disallowed')]), versions_reason: null });
  const unknown = result.findings.filter((finding) => finding.check_id === 'security.wordpress.version_unknown');
  assert.deepEqual(unknown.map((finding) => [finding.selector, finding.severity]), [['core:wordpress', 'info'], ['plugin:contact-form-7', 'info'], ['theme:astra', 'info']]);
  assert.match(String(unknown[1].evidence.detail), /robots.txt does not allow/);
  assert.match(String(unknown[2].evidence.detail), /it was not requested/);
});

test('a site that is not WordPress has no unit; without the feed the checks are skipped with the collector\'s reason', () => {
  const plain = audit([makePage({ url: `${SITE}/` })], { feed: null, versions: new Map(), versions_reason: null });
  assert.ok(plain.checks.every((stat) => stat.status === 'run' && stat.applicable === 0));
  const skipped = audit([wordpressPage()], null, 'No key, set wordfence_api_key.');
  assert.ok(skipped.checks.every((stat) => stat.status === 'skipped' && stat.skip_reason === 'No key, set wordfence_api_key.'));
  assert.equal(skipped.modules.security_wordpress.note, 'None of the checks behind this score could run.');
});

test('an informational record never makes a finding and never raises the severity', () => {
  const feed = feedOf([
    record({ id: 'info-1', type: 'plugin', slug: 'contact-form-7', ranges: [['*', true, '*', true]], cvss: { score: 9.8, rating: 'Critical' }, informational: true }),
    record({ id: 'low-1', type: 'theme', slug: 'astra', ranges: [['*', true, '5.0', false]], cvss: { score: 3.1, rating: 'Low' } }),
    record({ id: 'info-2', type: 'theme', slug: 'astra', ranges: [['*', true, '5.0', false]], cvss: { score: 10, rating: 'Critical' }, informational: true }),
  ]);
  const result = audit([wordpressPage('6.4.3')], { feed, versions: new Map([read('plugin', 'contact-form-7', '5.8.3'), read('theme', 'astra', '4.5.2')]), versions_reason: null });
  const byCheck = Object.fromEntries(result.findings.map((finding) => [finding.check_id, finding]));
  assert.equal(byCheck['security.wordpress.plugin_vulnerable'], undefined, 'only an informational record matches: a pass');
  const theme = byCheck['security.wordpress.theme_vulnerable'];
  assert.equal(theme.severity, 'low', 'the informational Critical record does not raise it');
  assert.equal(/** @type {any} */ (theme.evidence.observed).listed, 1);
  assert.deepEqual(/** @type {any} */ (theme.evidence.observed).vulnerabilities.map((/** @type {any} */ v) => v.link), ['https://www.wordfence.com/threat-intel/vulnerabilities/id/low-1']);
});

test('the evidence names the install folder, and says when the same slug is under another folder', () => {
  const page = (/** @type {string} */ url, /** @type {string[]} */ bases) => makePage({
    url, platform_signs: ['wordpress.generator'],
    wordpress: { generator: '6.4.3', core_files: [], components: bases.map((base) => ({ kind: /** @type {const} */ ('plugin'), slug: 'contact-form-7', origin: SITE, base })) },
  });
  const tr = `${SITE}/tr/wp-content/plugins/contact-form-7/readme.txt`;
  const result = audit([page(`${SITE}/tr/`, ['/tr']), page(`${SITE}/en/`, ['/en'])], {
    feed: FEED, versions: new Map([['plugin:contact-form-7', { kind: 'plugin', slug: 'contact-form-7', version: '5.8.3', outcome: 'read', reason: null, url: tr }]]), versions_reason: null,
  });
  const finding = result.findings.find((f) => f.check_id === 'security.wordpress.plugin_vulnerable');
  const observed = /** @type {any} */ (finding?.evidence.observed);
  assert.equal(finding?.url, tr);
  assert.equal(observed.install_folder, '/tr');
  assert.deepEqual(observed.also_loaded_under, ['/en']);
  assert.match(observed.version_note, /read in \/tr, the first install folder seen; the same slug under \/en can be another install/);
  const root = audit([wordpressPage()], { feed: FEED, versions: new Map([read('plugin', 'contact-form-7', '5.8.3')]), versions_reason: null });
  const plain = /** @type {any} */ (root.findings.find((f) => f.check_id === 'security.wordpress.plugin_vulnerable')?.evidence.observed);
  assert.equal(plain.install_folder, undefined, 'a root install names no folder');
});
