// The pages of a paginated list in the three duplicate checks (rule set 0.3.10).

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { SITE, makePage } from '../../helpers/factories.js';
import { assertWithin, cpuMs } from '../../helpers/timing.js';
import { audit } from './helpers.js';

const LIST = ['/recipes/', '/recipes/page/2/', '/recipes/page/3/'];
/** Pages with one title, one description and one text. @param {string[]} paths */
const alike = (paths) => paths.map((path) => makePage({ url: `${SITE}${path}`, titles: ['Recipes'], meta_descriptions: ['What we cook this week.'], text_hash: 'same' }));

for (const [id, count, detail] of [
  ['seo.title.duplicate', 'pages_with_same_title', '1 other page uses the same title.'],
  ['seo.meta_description.duplicate', 'pages_with_same_description', '1 other page uses the same meta description.'],
]) {
  test(`${id} lets the pages of a list share a text among themselves, but not with a page outside it`, () => {
    const alone = audit(id, { pages: alike(LIST) });
    assert.deepEqual([alone.units.length, alone.failed], [3, []]);

    const { findings } = audit(id, { pages: [...alike(LIST), ...alike(['/about'])] });
    assert.deepEqual(findings.map(({ url, evidence, related_urls }) => [url, evidence.observed, evidence.detail, related_urls]), [
      [`${SITE}/about`, { [count]: 2 }, detail, [`${SITE}/recipes/`]],
      ...LIST.map((path) => [`${SITE}${path}`, { [count]: 2 }, detail, [`${SITE}/about`]]),
    ]);

    const about = makePage({ url: `${SITE}/about`, titles: ['Who cooks here'], meta_descriptions: ['Three cooks and a garden.'] });
    assert.deepEqual(audit(id, { pages: [...alike(LIST), about] }).failed, [], 'a text of its own for the one page ends all four findings');
  });
}

test('seo.content.duplicate_body still counts every page of a list whose visible text is the same', () => {
  const { findings } = audit('seo.content.duplicate_body', { pages: alike(LIST) });
  assert.deepEqual(findings.map(({ url, evidence, related_urls }) => [url, /** @type {any} */ (evidence.observed).pages_with_same_text, related_urls]),
    LIST.map((path) => [`${SITE}${path}`, 3, LIST.filter((other) => other !== path).map((other) => `${SITE}${other}`)]));
});

test('500 pages with one title, the most a crawl may have, are counted in time when half of them are pages of one list', () => {
  const pages = alike(Array.from({ length: 250 }, (_, i) => [`/recipes/page/${i + 1}/`, `/note-${i + 1}/`]).flat());
  let counts;
  const ms = cpuMs(() => {
    counts = audit('seo.title.duplicate', { pages }).findings.map(({ evidence }) => /** @type {any} */ (evidence.observed).pages_with_same_title);
  });
  // A page of the list counts itself and the 250 notes; a note counts all notes and the list as one page.
  assert.deepEqual(counts, Array(500).fill(251));
  assertWithin(ms, 5_000, '500 pages with one title');
});
