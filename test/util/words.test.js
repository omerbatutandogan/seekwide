// What a word is, in writing systems with and without spaces between words (rule set 0.3.8).

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MAX_COUNTED_CHARS, countWords, splitWords } from '../../plugin/server/src/util/words.js';
import { CHINESE, JAPANESE, THAI } from '../helpers/unspaced-text.js';

const MIXED = '当院は予約制です。Open 10:00';

/** Runs `body` with another `Intl.Segmenter`, as on a Node built without the dictionaries. @param {unknown} segmenter @param {() => void} body */
function withSegmenter(segmenter, body) {
  const own = Intl.Segmenter;
  try {
    /** @type {any} */ (Intl).Segmenter = segmenter;
    body();
  } finally {
    Intl.Segmenter = own;
  }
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
});

test('counts runs when the platform has no segmenter or no dictionary', () => {
  const runs = ['当院は予約制です', 'Open', '10', '00'];
  const wordless = class { segment(/** @type {string} */ text) { return [{ segment: text, isWordLike: false }]; } };
  for (const segmenter of [undefined, wordless]) {
    withSegmenter(segmenter, () => {
      assert.deepEqual(splitWords(MIXED), runs);
      assert.equal(countWords(MIXED), 4);
    });
  }
  assert.ok(splitWords(MIXED).length > 4, 'the segmenter of this Node is back');
});
