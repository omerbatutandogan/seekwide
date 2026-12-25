// Checks and observations that look for words in a heading or a link whose words are divided by a line break (rule set 0.3.9).

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildContext } from '../../plugin/server/src/checks/engine.js';
import { buildObservations } from '../../plugin/server/src/observations/index.js';
import { SITE, makeCrawl } from '../helpers/factories.js';
import { readPage } from '../helpers/unspaced-text.js';
import { audit } from './seo/helpers.js';

test('a search is found in a heading of two lines, in a writing system without spaces between words too', () => {
  /** The language, the search, the markup of the h1, and whether the search is found; it was not in rule set 0.3.8 where the last item is false. @type {[string, string, string, boolean, boolean?][]} */
  const rows = [
    ['ja', '東京の歯医者', '東京の<br>歯医者', true], ['zh', '自行车修理', '<div>自行车</div><div>修理</div>', true], ['th', 'ตารางเวลา', 'ตาราง<br>เวลา', true],
    ['de', 'preise winter', 'Unsere Preise<br>Winter 2026', true, false], ['de', 'fahrplan', 'Fahr<br>plan', false, true],
  ];
  for (const [lang, query, h1, found] of rows) {
    const { units, failed } = audit('seo.keywords.target_not_in_h1', { pages: [readPage('/p', `<h1>${h1}</h1>`, { lang })] }, { pageTargets: [{ url: `${SITE}/p`, query }] });
    assert.deepEqual([units.length, failed.length], [1, found ? 0 : 1], h1);
  }
});

test('a contact link is recognised when a line break divides its text', () => {
  /** The language, the text, whether it is recognised, and whether rule set 0.3.8 did where that was another. @type {[string, string, number, number?][]} */
  const rows = [['ja', 'お問い<br>合わせ', 1], ['en', 'Contact<br>us', 1, 0],
    // Korean puts spaces between words, so a word that a line break cuts is two, like Fahr<br>plan: the price of this rule.
    ['ko', '문의<br>하기', 0, 1]];
  for (const [lang, text, recognised] of rows) {
    const ctx = buildContext(makeCrawl({ pages: [readPage('/', `<a href="/c">${text}</a>`, { lang })] }), {});
    const [contact] = buildObservations(ctx, ['cro']).filter((observation) => observation.id === 'cro.contact_path');
    assert.equal(/** @type {any} */ (contact.values).contact_link_pages, recognised, text);
  }
});
