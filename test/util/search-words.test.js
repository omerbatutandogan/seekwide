import assert from 'node:assert/strict';
import { test } from 'node:test';

import { findPhrase, hasPhrase, isBrandSearch, mentionsQuery, namesBrand, significantWords, usesQuery, words } from '../../plugin/server/src/util/search-words.js';

test('words are folded: lower case, accents removed, the Turkish İ and ı read as i', () => {
  assert.deepEqual(words('Café CRÈME'), ['cafe', 'creme']);
  assert.deepEqual(words('İSTANBUL ışık Ünlü Çiçek Şişli Dağ'), ['istanbul', 'isik', 'unlu', 'cicek', 'sisli', 'dag']);
  assert.deepEqual(words('cold-brew, 24/7 coffee!'), ['cold', 'brew', '24', '7', 'coffee']);
  assert.deepEqual(words('Кофе в Москве'), ['кофе', 'в', 'москве'], 'letters of any writing system');
});

test('significant words leave out words under three characters and English and Turkish function words', () => {
  assert.deepEqual(significantWords('How to make the best coffee at home'), ['make', 'best', 'coffee', 'home']);
  assert.deepEqual(significantWords('İstanbul için en iyi kahve nasıl yapılır'), ['istanbul', 'iyi', 'kahve', 'yapilir']);
  assert.deepEqual(significantWords('what is the'), [], 'a query of only function words has none');
  assert.deepEqual(significantWords('ve ile bir için'), []);
});

test('a short word with a digit in it stays significant, as a model number', () => {
  assert.deepEqual(significantWords('iphone 15 kılıf'), ['iphone', '15', 'kilif']);
  assert.deepEqual(significantWords('a4 paper at 7'), ['a4', 'paper', '7']);
  assert.equal(usesQuery('iPhone 14 cases', 'iphone 15 case'), false, 'another model number is another search');
  assert.equal(usesQuery('Cases for the iPhone 15', 'iphone 15 cases'), true);
});

test('a text uses a query when it holds every significant word as a whole word, in any order', () => {
  assert.equal(usesQuery('Cold brew coffee | Harbor', 'cold brew coffee'), true);
  assert.equal(usesQuery('Coffee, brewed cold', 'cold brew coffee'), false, 'brewed is not brew: no stemming');
  assert.equal(usesQuery('Coffee brew cold', 'cold brew coffee'), true, 'order does not matter');
  assert.equal(usesQuery('Coffees', 'coffee'), false, 'a plural is another word');
  assert.equal(usesQuery('Coffeehouse', 'coffee'), false, 'one word inside another is not the word');
  assert.equal(usesQuery('ISTANBUL KAHVE', 'İstanbul kahve'), true);
  assert.equal(usesQuery('ıstanbul kahve', 'İSTANBUL KAHVE'), true);
  assert.equal(usesQuery('Café crème', 'cafe creme'), true);
  assert.equal(usesQuery('the best coffee', 'how to coffee'), true, 'function words are not asked for');
  assert.equal(usesQuery('anything at all', 'what is the'), false, 'a query of only function words is never used');
});

test('a text mentions a query when its significant words stand one after another, in order', () => {
  assert.equal(mentionsQuery('We roast cold brew coffee every day.', 'cold brew coffee'), true);
  assert.equal(mentionsQuery('Coffee in Istanbul is good', 'coffee istanbul'), true, 'a function word between them does not count');
  assert.equal(mentionsQuery('Istanbul coffee', 'coffee istanbul'), false, 'the order counts');
  assert.equal(mentionsQuery('cold water and brew coffee', 'cold brew coffee'), false);
  assert.equal(mentionsQuery('anything', 'the and'), false);
});

test('brand searches are named by whole words, or by a name of several words without its spaces', () => {
  assert.equal(namesBrand('harbor coffee prices', 'harbor coffee'), true);
  assert.equal(namesBrand('harborcoffee', 'harbor coffee'), true);
  assert.equal(namesBrand('acmeville', 'acme'), false);
  assert.equal(namesBrand('anything', ''), false);
  assert.equal(isBrandSearch('Harbor Coffee menu', ['Harbor Coffee']), true);
  assert.equal(isBrandSearch('KAHVECİ ışık', ['Kahveci Işık']), true);
  assert.equal(isBrandSearch('cold brew', ['Harbor Coffee', '']), false);
});

test('a brand search is split on anything but letters and digits, and a possessive or suffix leaves the name', () => {
  assert.equal(isBrandSearch('harbor-coffee menu', ['Harbor Coffee']), true);
  assert.equal(isBrandSearch("harbor's coffee", ['Harbor Coffee']), true);
  assert.equal(isBrandSearch('harbor’s menu', ['Harbor']), true);
  assert.equal(isBrandSearch("Kahveci Işık'ın menüsü", ['Kahveci Işık']), true);
  assert.equal(isBrandSearch('harbor/coffee', ['harbor coffee']), true);
  assert.equal(isBrandSearch('coffee harbor', ['Harbor Coffee']), false, 'the words of the name in their order');
  assert.equal(isBrandSearch('harbors coffee', ['Harbor Coffee']), false);
});

test('findPhrase places a phrase wherever hasPhrase finds it, the Greek final sigma included', () => {
  // Lower-casing the whole text writes σ before ".Β" (a letter follows) and ς at the end; one word alone always ends in ς.
  const texts = ['ΚΑΦΕΣ.ΒΑΡΚΑ ΚΑΛΟΣ', 'Ο ΚΑΦΕΣ ΚΑΛΟΣ.', 'καφες καλος', 'ΚΑΦΕΣ.Β ΚΑΛΟΣ.Α'];
  for (const text of texts) {
    for (const query of ['καφες', 'ΚΑΦΕΣ', 'καλος', 'καφεσ']) {
      const wanted = significantWords(query);
      if (hasPhrase(significantWords(text), wanted)) assert.notEqual(findPhrase(text, wanted), null, `${text} / ${query}`);
    }
  }
  const at = findPhrase('Ο ΚΑΦΕΣ.ΚΑΛΟΣ τέλος', significantWords('καφες καλος'));
  assert.deepEqual(at, { start: 2, end: 13, firstEnd: 7, lastStart: 8 });
});
