// The language of letter case, the plain forms of characters (rule set 0.3.8) and whether a text shows anything (0.3.9).

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { caseLanguage, hasVisibleText, plainForms, trimEnd } from '../../plugin/server/src/util/strings.js';
import { assertWithin, cpuMs } from '../helpers/timing.js';

test('caseLanguage reads the language of a lang attribute', () => {
  assert.deepEqual(['tr', 'tr-TR', 'tr_TR', ' AZ', 'fil-PH'].map(caseLanguage), ['tr', 'tr', 'tr', 'AZ', 'fil']);
  assert.deepEqual([null, '', 'x', 'x-klingon', 'turkish', '-', '日本語'].map(caseLanguage), Array(7).fill('und'));
  assert.equal('I'.toLocaleLowerCase(caseLanguage(null)), 'i', 'the default rules, whatever the language of the machine');
  assert.equal('I'.toLocaleLowerCase(caseLanguage(' AZ')), 'ı');
});

test('plainForms reads the digits of every script and full-width characters', () => {
  for (const system of ['arab', 'arabext', 'beng', 'deva', 'fullwide', 'khmr', 'mathbold', 'mathsanb', 'mymr', 'thai']) {
    const digits = new Intl.NumberFormat(`en-u-nu-${system}`, { useGrouping: false, minimumIntegerDigits: 10 }).format(123456789);
    assert.notEqual(digits, '0123456789', system);
    assert.equal(plainForms(digits), '0123456789', system);
  }
  assert.equal(plainForms('\u{116D9}\u{116DA}\u{116E3}'), '909', 'two sets of digits that follow each other without a gap');
  assert.equal(plainForms('｜：Ａ／－'), '|:A/-');
  for (const text of ['2024²', '½', 'é', 'Ⅳ', '「夏」', '٪', '😀']) assert.equal(plainForms(text), text, 'nothing else changes');
});

test('trimEnd takes the given characters off the end only, and a long run of them costs one pass', () => {
  assert.equal(trimEnd('//a/b//', '/'), '//a/b');
  assert.equal(trimEnd('a.?b.)!', '.?!)'), 'a.?b');
  assert.equal(trimEnd('///', '/'), '');
  assert.equal(trimEnd('', '/'), '');
  // The pattern /\/+$/ needs 80 s of CPU for this one.
  const long = `${'/'.repeat(200_000)}x`;
  assertWithin(cpuMs(() => assert.equal(trimEnd(long, '/'), long)), 500, '200,000 slashes before a letter');
});

test('a text of white space and characters that Unicode has ignored in display shows nothing', () => {
  for (const text of ['', ' \n\t', '\u00A0', '\u200B', '\uFEFF', '\u00AD', '\u2060', '\u3164', ' \u200B\u00A0']) assert.equal(hasVisibleText(text), false, JSON.stringify(text));
  // A shopping cart, a sign of an icon font, a Persian word with a zero-width non-joiner.
  for (const text of ['a', '.', '→', '🛒', '\uE001', 'می\u200Cخواهم', '\u200Ba']) assert.equal(hasVisibleText(text), true, JSON.stringify(text));
});
