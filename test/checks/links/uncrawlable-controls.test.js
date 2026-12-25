// links.anchor.uncrawlable: a javascript: control that opens no page is not a
// link to fix (validation of 2026-11-12, fix 4). The hrefs model what real
// sites sent: a print button (`javascript:print();`), a back button
// (`javascript:history.back();`), menu toggles and share buttons
// (`javascript:;`). Whatever may open a page stays a finding, and so do
// data: URLs and scripts behind an onclick handler.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { hiddenDestination, leadsNowhere } from '../../../plugin/server/src/checks/links/anchor.js';
import { extractHtml } from '../../../plugin/server/src/extract/html.js';
import { SITE, makePage } from '../../helpers/factories.js';
import { audit, findingsFor, makeRawLink, statFor } from './support.js';

test('script links that only print, go back, close or do nothing, without onclick, are not units', () => {
  const page = makePage({
    url: `${SITE}/`,
    links: [
      makeRawLink({ href: 'javascript:print();', text: 'Print' }),
      makeRawLink({ href: 'javascript:history.back();', text: 'Back' }),
      makeRawLink({ href: 'javascript:;', text: '' }),
      makeRawLink({ href: 'javascript:void(0)', text: 'Menu' }),
      makeRawLink({ href: 'JAVASCRIPT: void 0 ;', text: 'Menu' }),
      makeRawLink({ href: 'javascript:void%280%29', text: 'Encoded' }),
      makeRawLink({ href: 'javascript:window.close(); return false;', text: 'Close' }),
    ],
  });
  const { result } = audit([page]);
  assert.equal(statFor(result, 'links.anchor.uncrawlable').applicable, 0);
});

test('a script link that may open a page fails, as do data: URLs and scripts that do nothing behind an onclick handler', () => {
  const page = makePage({
    url: `${SITE}/`,
    links: [
      makeRawLink({ href: "javascript:location='/post/1'", line: 3 }),
      makeRawLink({ href: "javascript:window.location.href='/products'" }),
      makeRawLink({ href: "javascript:goTo('products')" }),
      makeRawLink({ href: 'javascript:print();openPage()' }),
      makeRawLink({ href: 'vbscript:msgbox("x")' }),
      makeRawLink({ href: 'data:text/html,<h1>x</h1>' }),
      makeRawLink({ href: 'javascript:void(0)', has_onclick: true, line: 9 }),
    ],
  });
  const { result } = audit([page]);
  const stat = statFor(result, 'links.anchor.uncrawlable');
  assert.equal(stat.applicable, 7);
  assert.equal(stat.failed, 7);
  const onclick = findingsFor(result, 'links.anchor.uncrawlable').find((finding) => finding.line === 9);
  assert.equal(onclick?.evidence.detail, 'The href is a javascript: URL that does nothing itself, and the link relies on an onclick handler.');
});

test('the rule reads the script the way a browser does and refuses to guess on a long one', () => {
  assert.equal(leadsNowhere('java\nscript:\tvoid(0)'), true);
  assert.equal(leadsNowhere(`javascript:${'void(0);'.repeat(80)}`), false, 'longer than the code that is read');
  assert.equal(leadsNowhere('javascript:void(0'), false);
  assert.equal(hiddenDestination({ href: '/about', has_onclick: true }), null);
  assert.equal(hiddenDestination({ href: 'mailto:a@example.test', has_onclick: false }), null);
});

test('a script link that does nothing fails when another handler does what the link does (review of 2026-11-12)', () => {
  const html = `<a href="javascript:void(0)" onmousedown="go()">a</a><a href="javascript:;" ng-click="go()">b</a><a href="javascript:void(0)" data-href="/products">c</a>
<a href="javascript:void(0)" @click.prevent="go">d</a><a onmousedown="go()">e</a><a href="javascript:void(0)" class="toggle">f</a>`;
  const { links } = extractHtml(`<html><head><title>T</title></head><body>${html}</body></html>`, { responseUrl: `${SITE}/`, siteHost: new URL(SITE).host, includeSubdomains: false });
  assert.deepEqual(links.map((link) => hiddenDestination(link)), ['onclick', 'onclick', 'onclick', 'onclick', 'onclick', undefined]);
  const withHandler = { ...links[0], href: '' };
  assert.equal(hiddenDestination(withHandler), 'onclick', 'an element with no href and another handler fails like one with onclick');
  const { result } = audit([makePage({ url: `${SITE}/`, links })]);
  const details = findingsFor(result, 'links.anchor.uncrawlable').map((finding) => finding.evidence.detail ?? '');
  assert.equal(details.length, 5);
  assert.ok(details.some((detail) => /does nothing itself, and the link relies on a script handler or a router's route\.$/.test(detail)));
  assert.ok(details.includes('The link has no href and opens its page through a script handler or a router\'s route.'));
});

/** The links of a page with this body, as the crawler records them. */
const linksOf = (/** @type {string} */ body) => extractHtml(`<html><head><title>T</title></head><body>${body}</body></html>`, {
  responseUrl: `${SITE}/`, siteHost: new URL(SITE).host, includeSubdomains: false,
}).links;

test('a script made of harmless calls opens no page', () => {
  const harmless = [
    'location.reload()', 'window.location.reload(true);', 'parent.location.reload()', 'history.go(0)', 'history.go(-2)', 'self.history.back()',
    'history.forward(1)', 'window.stop()', "alert('Kommt bald; bitte warten')", "alert('Çok yakında açılacak!')", 'alert("It\'s closed; sorry")',
    "window.scrollTo({top: 0, behavior: 'smooth'})", '//', 'void(0);//menu', '//menu%0Avoid(0)', '{}', 'top.close();return false', 'print()/*x*/',
    '/* menu%0A toggle */void(0)', "alert('100% sicher')", "alert('Can\\'t open; call us')", 'alert("Room 5\\"; sorry")',
    "confirm('Sicher?')", 'focus()', 'window.blur()', 'document.close()', 'scroll(0, 120)', 'window.scrollBy(0, -200)', "alert('Tel. ' + '030 1')",
    'self.focus()', 'parent.scrollTo(0, 120)', 'top.alert(document.title)', 'document.focus()',
    // Constants that are not text.
    'undefined', 'null', 'true', 'false', '42', 'void(null)', "void('x')", "void 'x'", 'return', 'return true',
    // Not JavaScript's spelling, but nobody names a function of their own like this to open a page.
    'Print()', 'Window.Close()', 'History.back()', 'History.go(-1)', 'history.Forward()', 'Location.reload()', 'Scroll(0,0)', 'scrollto(0, 0)', 'Void(0)',
  ];
  for (const code of harmless) assert.equal(leadsNowhere(`javascript:${code}`), true, code);
});

test('a harmless call does not hide one that may open a page', () => {
  const opens = [
    "location.reload(goTo('/x'))", "void(window.open('/x'))", "alert(location='/x')", "alert('a'+goTo('/x'))", "alert('a');location='/x'",
    "alert(\"it's\");location='/x'", "/*'*/location='/x'/*'*/",
    // An escaped backslash does not escape the quote after it, so the string ends there.
    'alert(\'\\\\\');goTo("\')//")', "alert(\"\\\\\");goTo('\")//')",
    'print(`${goTo("x")}`)', "location.replace('/x')", "window.open('//example.test/x')", 'document.forms[0].submit()', 'history.back',
    // Functions of the site: the browser's own print, close, stop, focus and blur take no argument ...
    "print('/drucken/42')", "close('/start')", "window.stop('/x')", "focus('/x')", "self.blur('/x')", 'print(42)',
    // ... and JavaScript tells Confirm from confirm.
    "Print('haber_yazdir.asp?id=123')", "Confirm('/loeschen/5')", "Alert('/x')", "ScrollTo('/x')", 'Alert()', 'Confirm()', 'Stop()', 'Focus()', 'Blur()', 'ScrollBy()',
    // A line break ends a // comment, also next to an escape that is malformed. JavaScript has more than one kind of line break.
    "//c%0Alocation='/x'", "//c%0Dlocation='/x'", "//c%0Alocation='/x?p=100%'", "//c%E2%80%A8location='/x?p=100%'",
    // Quotes and slashes inside a regular expression start no string and no comment.
    "/'/;location='/x';/'/", "a=/[//]/;location='/x'",
    // Text that a script returns replaces the page.
    "prompt('Name?')", "'<h1>x</h1>'", "void 0%0A'<h1>x</h1>'",
    // Never closed, and as long as a script that is read.
    "alert('x", "'".repeat(499), "'\\".repeat(249), '/*'.repeat(249),
  ];
  for (const code of opens) assert.equal(leadsNowhere(`javascript:${code}`), false, code);
});

test('a script that the crawl record holds only in part may open a page', () => {
  const filler = 'x'.repeat(400);
  const links = linksOf(`<a href="javascript://${filler}%0Alocation='/a'">a</a><a href="javascript:/*${filler}*/location='/b'">b</a>
    <a href="javascript:void(0);alert('${filler}');location='/c'">c</a>`);
  assert.deepEqual(links.map((link) => hiddenDestination(link)), ['script', 'script', 'script']);
});

test('a router\'s route without an href is not crawlable; with an href from the server it is', () => {
  const links = linksOf(`<a routerLink="/x">a</a><a [routerLink]="[1]">b</a><a routerLink="/x" href="/x">c</a><a id="top">d</a>
    <a :href="item.url">e</a><a ng-href="{{u}}">f</a><a ui-sref="x.list">g</a><a href ui-sref="x.list">h</a>`);
  // The last four write a real href when their script runs, which this crawler cannot see.
  assert.deepEqual(links.map((link) => hiddenDestination(link)), ['onclick', 'onclick', null, null, null, null, null, null]);
  const { result } = audit([makePage({ url: `${SITE}/`, links })]);
  const detail = 'The link has no href and opens its page through a script handler or a router\'s route.';
  assert.deepEqual(findingsFor(result, 'links.anchor.uncrawlable').map((finding) => finding.evidence.detail), [detail, detail]);
});
