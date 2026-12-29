import assert from 'node:assert/strict';
import { test } from 'node:test';

import { GENERIC_ANCHORS, normalizeAnchorText } from '../../../plugin/server/src/checks/links/generic-anchors.js';
import { MAX_IDS } from '../../../plugin/server/src/extract/forms.js';
import { extractHtml } from '../../../plugin/server/src/extract/html.js';
import { SITE, makeLink, makePage } from '../../helpers/factories.js';
import { audit, findingsFor, makeRawLink, statFor } from './support.js';

/** @import { PageRecord } from '../../../plugin/server/src/types.js' */

const errorPage = (/** @type {string} */ path, /** @type {Partial<PageRecord>} */ extra = {}) =>
  makePage({ url: `${SITE}${path}`, status: 404, indexability: { indexable: false, reasons: ['status_404'] }, ...extra });

// ───────────── links.anchor.uncrawlable ─────────────

test('links.anchor.uncrawlable fails on javascript: hrefs that may open a page and on onclick-only links', () => {
  const home = makePage({
    url: `${SITE}/`,
    links: [
      makeRawLink({ href: 'javascript:openPage(7)', has_onclick: false, line: 21 }),
      makeRawLink({ href: 'JavaScript:goTo("shop")', has_onclick: true }),
      makeRawLink({ href: '  javascript:void(0)  ', has_onclick: true }),
      makeRawLink({ href: '', has_onclick: true, line: 30 }),
      makeRawLink({ href: '', has_onclick: false }),
      makeRawLink({ href: '   ', has_onclick: true }),
      makeRawLink({ href: 'mailto:hi@example.test' }),
      makeLink({ url: `${SITE}/`, href: '#', has_onclick: true }),
      makeLink({ url: `${SITE}/real`, href: '/real', has_onclick: true }),
    ],
  });
  const other = errorPage('/e', { links: [makeRawLink({ href: 'javascript:void(0)' })] });

  const { result } = audit([home, other]);
  const stat = statFor(result, 'links.anchor.uncrawlable');
  assert.equal(stat.applicable, 9);
  assert.equal(stat.failed, 4);
  assert.equal(stat.passed, 5);

  const findings = findingsFor(result, 'links.anchor.uncrawlable');
  assert.deepEqual(
    findings.map((f) => f.selector),
    ['a[href="  javascript:void(0)  "]', 'a[href=""]', 'a[href="JavaScript:goTo(\\"shop\\")"]', 'a[href="javascript:openPage(7)"]'],
  );
  const scriptLink = findings.find((f) => f.selector === 'a[href="javascript:openPage(7)"]');
  assert.equal(scriptLink?.line, 21);
  assert.deepEqual(scriptLink?.evidence.observed, { href: 'javascript:openPage(7)', has_onclick: false });
  assert.equal(scriptLink?.evidence.detail, 'The href is a javascript: URL.');
  const onclick = findings.find((f) => f.selector === 'a[href=""]');
  assert.equal(onclick?.line, 30);
  assert.match(onclick?.evidence.detail ?? '', /no href.*onclick/);
});

test('links.anchor.uncrawlable fails on vbscript: and data: hrefs, read as browsers read them', () => {
  const home = makePage({
    url: `${SITE}/`,
    links: [
      makeRawLink({ href: 'vbscript:msgbox("hi")', line: 4 }),
      makeRawLink({ href: 'data:text/html;base64,PGgxPmhpPC9oMT4=', line: 5 }),
      makeRawLink({ href: ' DATA:text/plain,x' }),
      makeRawLink({ href: 'java\nscript:location.assign("/a")' }),
      makeRawLink({ href: '\tjavascript:openPage(2)' }),
    ],
  });
  const { result } = audit([home]);
  const stat = statFor(result, 'links.anchor.uncrawlable');
  assert.equal(stat.applicable, 5);
  assert.equal(stat.failed, 5);
  const findings = findingsFor(result, 'links.anchor.uncrawlable');
  assert.deepEqual(findings.map((f) => f.evidence.detail).sort(), [
    'The href is a data: URL.', 'The href is a data: URL.', 'The href is a javascript: URL.', 'The href is a javascript: URL.', 'The href is a vbscript: URL.',
  ]);
  assert.equal(findings.find((f) => f.line === 4)?.evidence.detail, 'The href is a vbscript: URL.');
});

test('links.anchor.uncrawlable passes links to other programs and paths that only look like a scheme', () => {
  const home = makePage({
    url: `${SITE}/`,
    links: [
      makeRawLink({ href: 'mailto:hi@example.test' }),
      makeRawLink({ href: 'tel:+15551234567' }),
      makeRawLink({ href: 'sms:+15551234567' }),
      makeRawLink({ href: 'ftp://files.example.test/a.zip' }),
      makeLink({ url: `${SITE}/data/report.html`, href: 'data/report.html' }),
      makeLink({ url: `${SITE}/javascript-guide`, href: 'javascript-guide' }),
      makeLink({ url: `${SITE}/vbscript:x`, href: './vbscript:x' }),
      makeLink({ url: `${SITE}/data:x`, href: '/data:x' }),
    ],
  });
  const { result } = audit([home]);
  const stat = statFor(result, 'links.anchor.uncrawlable');
  assert.equal(stat.applicable, 8);
  assert.equal(stat.failed, 0);
});

test('links.anchor.uncrawlable passes ordinary links', () => {
  const home = makePage({
    url: `${SITE}/`,
    links: [makeLink({ url: `${SITE}/a`, href: '/a' }), makeLink({ url: 'https://other.test/', href: 'https://other.test/' })],
  });
  const { result } = audit([home]);
  const stat = statFor(result, 'links.anchor.uncrawlable');
  assert.equal(stat.applicable, 2);
  assert.equal(stat.failed, 0);
});

// ───────────── links.anchor.empty ─────────────

test('links.anchor.empty fails when a link has no text, no aria-label and no title attribute', () => {
  const home = makePage({
    url: `${SITE}/`,
    links: [
      makeLink({ url: `${SITE}/icon`, href: '/icon', text: '', aria_label: null, line: 18 }),
      makeLink({ url: `${SITE}/named`, href: '/named', text: 'Pricing' }),
      makeLink({ url: `${SITE}/labelled`, href: '/labelled', text: '', aria_label: 'Open the menu' }),
      makeLink({ url: `${SITE}/image`, href: '/image', text: 'Company logo', aria_label: null }),
      makeLink({ url: `${SITE}/titled`, href: '/titled', text: '', aria_label: null, title_attr: 'Open the cart' }),
      makeLink({ url: 'https://other.test/', href: 'https://other.test/', text: '' }),
      makeRawLink({ href: 'javascript:void(0)', text: '', aria_label: null }),
      makeRawLink({ href: '', text: '', has_onclick: true }),
    ],
  });
  const other = makePage({
    url: `${SITE}/error`,
    status: 404,
    indexability: { indexable: false, reasons: ['status_404'] },
    links: [makeLink({ url: `${SITE}/x`, href: '/x', text: '' })],
  });

  const { result } = audit([home, other]);
  const stat = statFor(result, 'links.anchor.empty');
  // Six links have a URL. Links without a URL and links on non-html pages are not units.
  assert.equal(stat.applicable, 6);
  assert.equal(stat.failed, 2);
  assert.equal(stat.passed, 4);

  const findings = findingsFor(result, 'links.anchor.empty');
  assert.deepEqual(findings.map((f) => f.selector), ['a[href="/icon"]', 'a[href="https://other.test/"]']);
  assert.equal(findings[1].url, `${SITE}/`);
  const icon = findings.find((f) => f.selector === 'a[href="/icon"]');
  assert.equal(icon?.line, 18);
  assert.equal(icon?.severity, 'medium');
  assert.deepEqual(icon?.evidence.observed, { text: '', aria_label: null, title_attr: null, target_url: `${SITE}/icon` });
  assert.equal(icon?.evidence.expected, 'Visible text, image alt text, an aria-label or a title attribute');
});

test('links.anchor.empty passes a link that has text, an aria-label or a title attribute', () => {
  const home = makePage({
    url: `${SITE}/`,
    links: [
      makeLink({ url: `${SITE}/text`, href: '/text', text: 'About', aria_label: null, title_attr: null }),
      makeLink({ url: `${SITE}/aria`, href: '/aria', text: '', aria_label: 'Basket', title_attr: null }),
      makeLink({ url: `${SITE}/title`, href: '/title', text: '', aria_label: null, title_attr: 'Contact us' }),
    ],
  });
  const { result } = audit([home]);
  const stat = statFor(result, 'links.anchor.empty');
  assert.equal(stat.applicable, 3);
  assert.equal(stat.passed, 3);
  assert.equal(stat.failed, 0);
});

test('links.anchor.empty names a link with a quote in its href with an escaped selector', () => {
  const home = makePage({
    url: `${SITE}/`,
    links: [makeLink({ url: `${SITE}/q`, href: '/q"x"\\y', text: '' })],
  });
  const { result } = audit([home]);
  assert.deepEqual(findingsFor(result, 'links.anchor.empty').map((f) => f.selector), ['a[href="/q\\"x\\"\\\\y"]']);
});

// ───────────── links.anchor.generic ─────────────

test('links.anchor.generic fails on generic text in each supported language', () => {
  const generic = [
    'Click here',
    '  READ   MORE »',
    'Learn more...',
    'Buraya tıklayın.',
    'TIKLAYIN',
    'İncele',
    'Devamını oku',
    'Hier klicken',
    'Weiterlesen',
    'Haz clic aquí',
    'Más',
    'En savoir plus !',
    'Lire la suite →',
  ];
  const links = generic.map((text, index) => makeLink({ url: `${SITE}/p${index}`, href: `/p${index}`, text, line: index + 1 }));
  const home = makePage({ url: `${SITE}/`, links });

  const { result } = audit([home]);
  const stat = statFor(result, 'links.anchor.generic');
  assert.equal(stat.applicable, generic.length);
  assert.equal(stat.failed, generic.length);

  const findings = findingsFor(result, 'links.anchor.generic');
  assert.equal(findings.length, generic.length);
  assert.ok(findings.every((f) => f.severity === 'info' && f.weight === 0 && f.confidence === 'likely'));
  const first = findings.find((f) => f.selector === 'a[href="/p0"]');
  assert.deepEqual(first?.evidence.observed, { text: 'Click here', target_url: `${SITE}/p0` });
  assert.equal(first?.line, 1);
});

test('links.anchor.generic passes descriptive text and skips links without text or URL', () => {
  const home = makePage({
    url: `${SITE}/`,
    links: [
      makeLink({ url: `${SITE}/a`, href: '/a', text: 'Read our pricing guide' }),
      makeLink({ url: `${SITE}/b`, href: '/b', text: 'Contact' }),
      makeLink({ url: `${SITE}/c`, href: '/c', text: 'Click here for the pricing guide' }),
      makeLink({ url: `${SITE}/d`, href: '/d', text: '→' }),
      makeLink({ url: `${SITE}/empty`, href: '/empty', text: '' }),
      makeRawLink({ href: 'mailto:hi@example.test', text: 'click here' }),
    ],
  });
  const other = makePage({
    url: `${SITE}/error`,
    status: 404,
    indexability: { indexable: false, reasons: ['status_404'] },
    links: [makeLink({ url: `${SITE}/x`, href: '/x', text: 'here' })],
  });

  const { result } = audit([home, other]);
  const stat = statFor(result, 'links.anchor.generic');
  assert.equal(stat.applicable, 4);
  assert.equal(stat.failed, 0);
  assert.equal(findingsFor(result, 'links.anchor.generic').length, 0);
});

test('normalizeAnchorText lower-cases, drops punctuation and folds Turkish i', () => {
  assert.equal(normalizeAnchorText('  Click   HERE!! '), 'click here');
  assert.equal(normalizeAnchorText('Read more »'), 'read more');
  assert.equal(normalizeAnchorText('Learn more…'), 'learn more');
  assert.equal(normalizeAnchorText('TIKLAYIN'), normalizeAnchorText('tıklayın'));
  assert.equal(normalizeAnchorText('İNCELE'), normalizeAnchorText('incele'));
  assert.equal(normalizeAnchorText('Aquí'), normalizeAnchorText('aquí'));
});

test('the generic anchor list holds every phrase from the spec', () => {
  const spec = [
    'click here', 'here', 'read more', 'more', 'learn more', 'this', 'link', 'this link', 'this page',
    'continue', 'continue reading', 'details', 'more info', 'more information', 'website', 'article',
    'tıklayın', 'buraya tıklayın', 'burada', 'buraya', 'devamı', 'devamını oku', 'daha fazla', 'detaylar', 'incele',
    'hier', 'hier klicken', 'mehr', 'weiterlesen', 'mehr erfahren',
    'aquí', 'haz clic aquí', 'leer más', 'más', 'ver más',
    'ici', 'cliquez ici', 'lire la suite', 'en savoir plus', 'plus',
  ];
  assert.equal(spec.length, 40);
  for (const phrase of spec) assert.ok(GENERIC_ANCHORS.has(normalizeAnchorText(phrase)), phrase);
  assert.equal(GENERIC_ANCHORS.size, 40);
});

test('links.anchor.generic fails on "website" and "article" alone, not on a text that says which one', () => {
  const texts = ['Website »', 'ARTICLE', 'Website design', 'Article 5'];
  const links = texts.map((text, i) => makeLink({ url: `${SITE}/${i}`, href: `/${i}`, text }));
  const { result } = audit([makePage({ url: `${SITE}/`, links })]);
  assert.equal(statFor(result, 'links.anchor.generic').applicable, 4);
  assert.deepEqual(findingsFor(result, 'links.anchor.generic').map((finding) => finding.selector), ['a[href="/0"]', 'a[href="/1"]']);
});

// ───────────── what names a link (rule set 0.3.9) ─────────────

/** The anchor findings of a page, by the last part of their ids. @param {PageRecord} page */
const anchorFindings = (page) => ['empty', 'generic'].filter((name) => findingsFor(audit([page]).result, `links.anchor.${name}`).length > 0);

test('a link is empty or generic by what its text, its labels and its title say', () => {
  const ids = Array.from({ length: MAX_IDS + 5 }, (_, i) => `<i id="i${i}"></i>`).join('');
  /** The page, what is reported on it, and what rule set 0.3.8 reported where that was another. @type {[string, string[], string[]?][]} */
  const rows = [
    // An invisible character is no text and no label.
    ['<a href="/x">&#8203;</a>', ['empty'], []], ['<a href="/x">&shy;</a>', ['empty'], []],
    ['<a href="/x" aria-label="&#8203;"></a>', ['empty'], []], ['<a href="/x" title="&#8288;"></a>', ['empty'], []],
    ['<a href="/x" aria-label="&#8203;">Read more</a>', ['generic'], []],
    // The words of the elements that aria-labelledby names count as an aria-label does.
    ['<h2 id="h">Boats</h2><a href="/x" aria-labelledby="h"></a>', [], ['empty']], ['<h2 id="h" hidden>Boats</h2><a href="/x" aria-labelledby="h"></a>', [], ['empty']],
    ['<h2 id="h">Boats</h2><a id="r" href="/x" aria-labelledby="r h">Read more</a>', [], ['generic']],
    ['<h2 id="h">Boats</h2><a href="/x" aria-labelledby="h">Read more</a><a href="/x">Read more</a>', [], ['generic']],
    // Words that are not known, because the page has more ids than are remembered, are no reason to report.
    [`${ids}<h2 id="late">Boats</h2><a href="/x" aria-labelledby="late"></a>`, [], ['empty']],
    [`${ids}<h2 id="late">Boats</h2><a href="/x" aria-labelledby="late">Read more</a>`, [], ['generic']],
    ['<a href="/x">Read<br>more</a>', ['generic'], []], ['<a href="/x"><div>Learn</div><div>more</div></a>', ['generic'], []],
    ['<a href="/x">&#xFEFF;</a>', ['empty']], ['<a href="/x">&nbsp;</a>', ['empty']], ['<a href="/x" aria-labelledby="gone"></a>', ['empty']],
    ['<a href="/x" aria-labelledby="gone">Read more</a>', ['generic']], ['<a id="r" href="/x" aria-labelledby="r">Read more</a>', ['generic']],
    ['<b id="r">Read more</b><a href="/x" aria-labelledby="r">Read more</a>', ['generic']], ['<a href="/x"><b>H</b>ere</a>', ['generic']],
    // Known limits: hidden text inside a link counts as its text, and the title of an element inside it does not count.
    ['<a href="/x"><svg></svg><span style="display:none">Cart</span></a>', []], ['<a href="/x"><svg></svg><span hidden>Cart</span></a>', []],
    ['<a href="/x"><svg></svg><span style="visibility:hidden">Cart</span></a>', []], ['<a href="/x"><img alt="Boats" style="display:none"></a>', []],
    ['<a href="/x"><i class="fa" title="Facebook"></i></a>', ['empty']], ['<a href="/x"><img alt="" title="IMG_0423"></a>', ['empty']],
    ['<a href="/x"><span aria-hidden="true">→</span></a>', []], ['<a href="/x"><i class="material-icons" aria-hidden="true">home</i></a>', []],
    ['<a href="/x"><span style="position:absolute;left:-9999px">Basket</span></a>', []], ['<a href="/x"><div hidden="until-found">Boats</div></a>', []],
    ['<a href="/x">🛒</a>', []], ['<a href="/x">&#xE001;</a>', []], ['<a href="/x">می&zwnj;خواهم</a>', []],
    ['<a href="/x">&#8203;</a><a href="/x">Boats</a>', []], [`<a href="/x"><svg>${'<path d="M0 0"/>'.repeat(420)}</svg><h3>Our boats</h3></a>`, []],
  ];
  for (const [body, reported] of rows) {
    const { links } = extractHtml(`<html><head><title>T</title></head><body>${body}</body></html>`, { responseUrl: `${SITE}/c`, siteHost: 'example.test', includeSubdomains: false });
    assert.deepEqual(anchorFindings(makePage({ url: `${SITE}/c`, links })), reported, body.slice(-160));
  }
});

test('a link of a crawl made before rule set 0.3.9 is judged by its text, aria-label and title', () => {
  const judge = (/** @type {Parameters<typeof makeLink>[0]} */ link) => anchorFindings(makePage({ links: [makeLink({ url: `${SITE}/x`, ...link })] }));
  assert.equal('labelledby' in makeLink({ url: `${SITE}/x` }), false);
  assert.deepEqual([judge({ text: 'Cart' }), judge({ text: '\u200B' }), judge({ text: 'Read more' }), judge({ text: '', title_attr: 'Cart' })], [[], ['empty'], ['generic'], []]);
});
