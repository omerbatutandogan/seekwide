// The words aria-labelledby gives a link (LinkRecord.labelledby, rule set 0.3.9).

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MAX_LIST_CHARS, textChars } from '../../plugin/server/src/extract/dom.js';
import { referencedWords } from '../../plugin/server/src/extract/form-markup.js';
import { MAX_IDS, formsState } from '../../plugin/server/src/extract/forms.js';
import { extractHtml } from '../../plugin/server/src/extract/html.js';
import { MAX_LINKS } from '../../plugin/server/src/extract/html-elements.js';
import { assertWithin, cpuMs } from '../helpers/timing.js';

/** @param {string} body */
const links = (body) => extractHtml(`<html><head><title>T</title></head><body>${body}</body></html>`, { responseUrl: 'https://example.test/c', siteHost: 'example.test', includeSubdomains: false }).links;

test('a link records the words of the elements its aria-labelledby names, in its order', () => {
  /** @type {[string, string][]} */
  const rows = [
    ['<h2 id="h">Boats</h2><a href="/x" aria-labelledby="h"></a>', 'Boats'],
    ['<h2 id="h" hidden>Boats</h2><a href="/x" aria-labelledby="h"></a>', 'Boats'],
    ['<a id="r" href="/x" aria-labelledby="r h">Read more</a><h2 id="h">Boats</h2>', 'Read more Boats'],
    ['<h2 id="h">Boats</h2><a href="/x" aria-labelledby=" gone\nh "></a>', 'Boats'],
    ['<b id="b" aria-label="Our boats">x</b><a href="/x" aria-labelledby="b"></a>', 'Our boats'],
    ['<b id="b" aria-label="&#8203;">Boats</b><a href="/x" aria-labelledby="b"></a>', 'Boats'],
    ['<b id="b"><img alt="Blue"> boat<br>hire</b><a href="/x" aria-labelledby="b"></a>', 'Blue boat hire'],
    ['<i id="i" title="Basket"></i><a href="/x" aria-labelledby="i"></a>', 'Basket'],
    ['<img id="i" alt="Boats" title="IMG_0423"><a href="/x" aria-labelledby="i"></a>', 'Boats'],
    ['<img id="i" title="Boats"><a href="/x" aria-labelledby="i"></a>', 'Boats'],
    ['<svg><title id="t">Boats</title></svg><a href="/x" aria-labelledby="t"></a>', 'Boats'],
  ];
  for (const [body, words] of rows) assert.equal(links(body)[0].labelledby, words, body);
  const [long] = links(`<p id="p">${'boat '.repeat(60)}</p><a href="/x" aria-labelledby="p p"></a>`);
  assert.deepEqual([long.labelledby?.length, long.labelledby?.at(-1)], [100, '…']);
});

test('a link without the attribute, or whose references say nothing, has no such field', () => {
  for (const body of [
    '<a href="/x">Boats</a>', '<a href="/x" aria-labelledby=" ">Boats</a>', '<a href="/x" aria-labelledby="gone">Boats</a>',
    '<i id="i"></i><a href="/x" aria-labelledby="i"></a>', '<i id="i">&#8203;</i><a href="/x" aria-labelledby="i"></a>',
    '<img id="i" alt="" title="IMG_0423"><a href="/x" aria-labelledby="i"></a>',
  ]) assert.equal('labelledby' in links(body)[0], false, body);
});

test('the words are not known when an id is past the remembered ones or the reading of the ids failed', () => {
  const ids = Array.from({ length: MAX_IDS + 5 }, (_, i) => `<i id="i${i}"></i>`).join('');
  const [late, known] = links(`<h2 id="h">Boats</h2>${ids}<h2 id="late">Sails</h2><a href="/x" aria-labelledby="h late"></a><a href="/y" aria-labelledby="h"></a>`);
  assert.deepEqual([late.labelledby, known.labelledby], [null, 'Boats']);
  assert.equal(referencedWords(['h'], { ...formsState('https://example.test/'), failed: true }), null);
});

test('the words count towards the characters that the lists of one page may hold', () => {
  const card = (/** @type {number} */ i) => `<a href="/${i}/${'p'.repeat(400)}" aria-labelledby="h"></a>`;
  const kept = links(`<h2 id="h">${'boats '.repeat(30)}</h2>${Array.from({ length: MAX_LINKS }, (_, i) => card(i)).join('')}`);
  const total = kept.reduce((sum, link) => sum + textChars(link), 0);
  assert.ok(kept.length < MAX_LINKS && kept.every((link) => link.labelledby?.length === 100));
  assert.ok(total <= MAX_LIST_CHARS + 1000, `${total} characters`);
});

test('naming thousands of links by one large element costs about what the page costs without', () => {
  const body = (/** @type {string} */ attribute) => `<div id="big">${'<b></b>'.repeat(60_000)}</div>${`<a href="/x" ${attribute}>x</a>`.repeat(MAX_LINKS)}`;
  const without = cpuMs(() => links(body('aria-label="y"')));
  assertWithin(cpuMs(() => links(body(`aria-labelledby="${'big '.repeat(10)}"`))), without * 4 + 300, `${MAX_LINKS} links named by one large element (${Math.round(without)} ms without)`);
});
