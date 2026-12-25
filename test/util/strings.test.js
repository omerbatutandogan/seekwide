// The language of letter case and the plain forms of characters (rule set 0.3.8).

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { caseLanguage, plainForms } from '../../plugin/server/src/util/strings.js';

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
