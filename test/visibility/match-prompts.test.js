// Matching the brand and the site, and the prompt set.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { brandMatcher, citationUrl, foldText, siteMatcher } from '../../plugin/server/src/visibility/match.js';
import { cleanPrompts, promptSetId, samplePlan } from '../../plugin/server/src/visibility/prompts.js';
import { InputError } from '../../plugin/server/src/util/errors.js';

test('a brand is matched on whole words, after folding case, width and diacritics', () => {
  const match = brandMatcher(['Café Nova', 'Nova Labs']);
  assert.equal(match('We liked CAFE  NOVA in Paris.').matched, true);
  assert.equal(match('Ｃａｆé Nova is good').matched, true, 'full-width letters fold with NFKC');
  assert.equal(match('nova labs, and others').matched, true);
  assert.equal(match('cafénova and Novalabs').matched, false, 'no match inside a longer word');
  assert.equal(match('Café Nova2 is a typo').matched, false, 'a digit right after is part of the word');
  assert.equal(match('').matched, false);
  assert.equal(brandMatcher(['  ']).call(null, 'anything').matched, false);
});

test('a mention keeps a short window of the folded text around it', () => {
  const { window } = brandMatcher(['Acme'])(`${'x'.repeat(100)} the Acme widget ${'y'.repeat(100)}`);
  assert.ok(window !== null && window.includes('acme') && window.length <= 60, window ?? '');
  assert.equal(foldText('Ümlaut ÅNGSTRÖM'), 'umlaut angstrom');
});

test('a citation is on the site when its host has the site\'s registrable domain', () => {
  const onSite = siteMatcher('https://www.acme.co.uk/');
  assert.equal(onSite('https://acme.co.uk/pricing'), true);
  assert.equal(onSite('https://shop.acme.co.uk/a?b=c'), true);
  assert.equal(onSite('http://ACME.co.uk.'), true);
  assert.equal(onSite('https://acme.com/'), false);
  assert.equal(onSite('https://notacme.co.uk/'), false);
  assert.equal(onSite('ftp://acme.co.uk/'), false);
  assert.equal(onSite('not a url'), false);
  const tenant = siteMatcher('https://acme.vercel.app/');
  assert.equal(tenant('https://other.vercel.app/'), false, 'a sister tenant on a shared suffix is not the site');
  assert.throws(() => siteMatcher('mailto:a@b.c'), TypeError);
});

test('prompts are cleaned, limited and told apart ignoring case', () => {
  assert.deepEqual(cleanPrompts(['  best\u202e crm\n for  shops ', 'Other one']), ['best crm for shops', 'Other one']);
  assert.throws(() => cleanPrompts([]), InputError);
  assert.throws(() => cleanPrompts(Array.from({ length: 51 }, (_, i) => `prompt ${i}`)), /at most 50/);
  assert.throws(() => cleanPrompts(['ab']), /Prompt 1 must have 3 to 500/);
  assert.throws(() => cleanPrompts(['x'.repeat(501)]), /3 to 500/);
  assert.throws(() => cleanPrompts(['Best CRM', 'best crm']), /Prompt 2 repeats/);
  assert.throws(() => cleanPrompts([42]), /Prompt 1/);
});

test('a prompt set id depends on the prompts and their order only', () => {
  const id = promptSetId(['a b c', 'd e f']);
  assert.match(id, /^[0-9a-f]{16}$/);
  assert.equal(promptSetId(['a b c', 'd e f']), id);
  assert.notEqual(promptSetId(['d e f', 'a b c']), id);
});

test('the plan asks every prompt once per round, shuffled by the seed', () => {
  const plan = samplePlan(10, 5, 42);
  assert.equal(plan.length, 50);
  for (let index = 0; index < 10; index += 1) {
    assert.deepEqual(plan.filter((item) => item.prompt_index === index).map((item) => item.sample), [1, 2, 3, 4, 5]);
  }
  for (let round = 0; round < 5; round += 1) {
    assert.deepEqual(plan.slice(round * 10, round * 10 + 10).map((item) => item.prompt_index).sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  }
  assert.deepEqual(samplePlan(10, 5, 42), plan, 'the same seed gives the same order');
  assert.notDeepEqual(samplePlan(10, 5, 43), plan);
});

test('links and URLs in an answer are not mentions: OpenAI writes each citation into the text', () => {
  const match = brandMatcher(['Acme']);
  assert.equal(match('Shops like it. ([acme.com](https://acme.com/crm?utm_source=openai))').matched, false);
  assert.equal(match('See https://www.acme.com/pricing for prices.').matched, false);
  assert.equal(match('[Pricing](https://acme.com/pricing)').matched, false);
  const named = match('Acme is popular ([zed.io](https://zed.io/acme?utm_source=openai)).');
  assert.equal(named.matched, true);
  assert.ok(named.window !== null && !named.window.includes('zed.io/acme'), 'the window is cut from the prose');
  assert.equal(match('Visit acme.com to start.').matched, true, 'a domain written in the prose names the brand');
  assert.equal(match('1. **[Acme CRM](https://acme.com/crm)** is good.').matched, true, 'a link that names the brand keeps its text');
  assert.equal(match('([www.acme.com](https://www.acme.com/))').matched, false);
  const wiki = match('[Zed](https://en.wikipedia.org/wiki/Acme_(company)) is another.');
  assert.equal(wiki.matched, false, 'a URL with parentheses is removed whole');
  assert.equal(match('Read more ([Acme Pricing | Acme](https://acme.com/pricing)).').matched, false, 'a citation titled with the page title is not a mention');
  assert.equal(brandMatcher(['Booking.com'])('Try [Booking.com](https://www.booking.com/) for hotels.').matched, true, 'a linked brand that looks like a domain still counts');
  const window = brandMatcher(['Acme'])(`Acme\u0001 is ${'very '.repeat(20)}good`).window ?? '';
  assert.ok(!/[\u0000-\u001f]/.test(window) && window.length <= 200);
  assert.ok((brandMatcher(['x'.repeat(250)])('x'.repeat(250)).window ?? '').length <= 200, 'a long brand name gives a window the record accepts');
});

test('a cited URL is stored as parsed, without its fragment and utm parameters', () => {
  assert.equal(citationUrl('https://a.com/x\u0001y'), 'https://a.com/x%01y');
  assert.equal(citationUrl('https://acme.com/p?utm_source=openai&id=2#top'), 'https://acme.com/p?id=2');
  assert.equal(citationUrl('https://acme.com/p?utm_source=openai'), 'https://acme.com/p');
  assert.equal(citationUrl('https://x.com/?q=a%20b&utm_source=openai'), citationUrl('https://x.com/?q=a%20b'), 'the rest of the query stays as written');
  assert.equal(citationUrl('https://x.com/?a/b&utm_medium=x'), 'https://x.com/?a/b');
  assert.equal(citationUrl('javascript:alert(1)'), null);
  assert.equal(citationUrl(`https://a.com/${'x'.repeat(2100)}`), null);
});
