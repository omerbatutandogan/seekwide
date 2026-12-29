// What a word is, in writing systems with and without spaces between words (rule set 0.3.8).

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';

import { MAX_COUNTED_CHARS, PERHAPS_UNSPACED, UNSPACED, countWords, splitWords } from '../../plugin/server/src/util/words.js';
import { CHINESE, JAPANESE, THAI } from '../helpers/unspaced-text.js';

const MIXED = '当院は予約制です。Open 10:00';

/**
 * What an expression gives in a Node of its own whose `Intl.Segmenter` is another one.
 * @param {string} segmenter @param {string} expression
 */
function inNodeWith(segmenter, expression) {
  const words = JSON.stringify(new URL('../../plugin/server/src/util/words.js', import.meta.url).href);
  const script = `Intl.Segmenter = ${segmenter}; const { countWords, splitWords } = await import(${words}); process.stdout.write(JSON.stringify(${expression}));`;
  return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '--eval', script], { encoding: 'utf8' }));
}

test('counts words in scripts with and without spaces', () => {
  for (const text of [JAPANESE, CHINESE, THAI]) {
    const words = countWords(text);
    assert.ok(text.length >= 300);
    assert.ok(words > 60 && words < text.length / 2 + 50, `${words} words in ${text.length} characters: ${text.slice(0, 20)}`);
  }
  assert.equal(countWords('Open daily 10:00, Kadıköy'), 5);
  assert.equal(countWords('नमस्ते दुनिया'), 2, 'vowel signs are part of the word');
  assert.equal(countWords(''), 0);
  assert.equal(countWords('、。'), 0);
  assert.equal(countWords('日、本'), 2, 'day and book, not Japan');
  assert.ok(countWords(MIXED) > 3 + 2, 'Open, 10 and 00 and more than two Japanese words');
});

test('finds the words of every writing system that puts no space between them', () => {
  // One run of letters each: "This road leads to the river." and the like.
  const sentences = { Han: '这条路通往河边', Hiragana: 'このみちはかわにつづいています', Katakana: 'オレンジジュースとアップルパイ', Thai: 'ถนนสายนี้ไปถึงแม่น้ำ', Lao: 'ຖະໜົນນີ້ໄປເຖິງແມ່ນ້ຳ', Khmer: 'ផ្លូវនេះទៅដល់ទន្លេ', Myanmar: 'ဒီလမ်းကမြစ်ကိုရောက်တယ်' };
  for (const [script, sentence] of Object.entries(sentences)) {
    const words = splitWords(sentence);
    assert.ok(words.length > 2, `${script}: ${words.join(' ')}`);
    assert.equal(words.join(''), sentence, 'nothing of the run is lost');
    assert.equal(countWords(sentence), words.length);
  }
  assert.equal(countWords('オレンジジュース'), 2, 'Katakana alone: orange juice');
  assert.deepEqual(splitWords('\u0E31ภาษา'), ['ภาษา'], 'a vowel sign without its letter is no word');
});

test('a sign of such a writing system that is no letter leaves the count as it is', () => {
  assert.equal(countWords('Tour 4,000៛ per person'), 5, 'a price in Cambodian riel');
  assert.deepEqual(splitWords('Tour 4,000៛ per person'), ['Tour', '4', '000', 'per', 'person']);
  assert.equal(countWords('㌔'), 0);
});

test('a very long text is estimated from its first characters', () => {
  const long = JAPANESE.repeat(Math.ceil(200_000 / JAPANESE.length));
  const estimate = countWords(long);
  const exact = splitWords(long).length;
  assert.ok(Math.abs(estimate - exact) < exact * 0.02, `${estimate} estimated, ${exact} counted`);
  assert.ok(estimate > countWords(long.slice(0, MAX_COUNTED_CHARS)), 'the cap limits what is read, not the count');
  const part = countWords(long.slice(0, Math.round(long.length * 0.6)));
  assert.ok(part * 2 > estimate && part < estimate, 'three fifths of the text are more than half of its words');
  // Long words up to the limit and short ones behind it: the estimate is low, because only the long ones were read.
  const changing = `${'ありがとうございました'.repeat(1000).slice(0, MAX_COUNTED_CHARS)} ${'猫犬鳥魚'.repeat(MAX_COUNTED_CHARS / 4)}`;
  assert.ok(countWords(changing) < splitWords(changing).length * 0.8, `${countWords(changing)} estimated, ${splitWords(changing).length} counted`);
});

test('counts runs on a Node that has no segmenter, cannot make one or finds no word with it', () => {
  const failing = 'class { constructor() { throw new RangeError("Internal error. Icu error."); } }';
  const wordless = 'class { segment(text) { return [{ segment: text, isWordLike: false }]; } }';
  for (const segmenter of ['undefined', failing, wordless]) {
    assert.deepEqual(inNodeWith(segmenter, `[splitWords('${MIXED}'), countWords('${MIXED}')]`), [['当院は予約制です', 'Open', '10', '00'], 4], segmenter);
  }
});

test('makes one segmenter for all texts, and none before a text needs it', () => {
  const counting = 'class extends Intl.Segmenter { constructor(...options) { super(...options); globalThis.made = (globalThis.made ?? 0) + 1; } }';
  const [plain, korean, before, first, second, made] = inNodeWith(counting, `[splitWords('Open 10:00').length, splitWords('안녕하세요 여러분').length, globalThis.made ?? 0, countWords('${MIXED}'), countWords('${MIXED}'), globalThis.made]`);
  assert.deepEqual([plain, korean, before], [3, 2, 0], 'Korean passes the quick check but has spaces');
  assert.deepEqual([first, made], [second, 1]);
});

test('the quick check misses no character of the writing systems without spaces', () => {
  let characters = 0;
  for (let code = 0; code <= 0x10FFFF; code++) {
    const character = String.fromCodePoint(code);
    if (!UNSPACED.test(character)) continue;
    characters += 1;
    assert.ok(PERHAPS_UNSPACED.test(character), `U+${code.toString(16).toUpperCase()}`);
  }
  assert.ok(characters > 90_000, `${characters} characters`);
});
