// The pages of two crawls compared by path, for a redesign or a move to a new address.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { comparePages, pathOf } from '../../plugin/server/src/store/compare-pages.js';
import { SITE, makeCrawl, makePage, makeRedirect } from '../helpers/factories.js';

const IDS = { base: 'r1', current: 'r2' };

test('pages are sorted into kept, redirected, failing, not reached and added, by path and query', () => {
  const base = makeCrawl({
    pages: [
      makePage({ url: `${SITE}/` }),
      makePage({ url: `${SITE}/about` }),
      makePage({ url: `${SITE}/shop?page=2` }),
      makePage({ url: `${SITE}/old-blog` }),
      makePage({ url: `${SITE}/contact` }),
      makePage({ url: `${SITE}/press` }),
      makeRedirect(`${SITE}/was-a-redirect`, `${SITE}/`),
    ],
  });
  const current = makeCrawl({
    pages: [
      makePage({ url: `${SITE}/` }),
      makePage({ url: `${SITE}/about` }),
      makePage({ url: `${SITE}/shop?page=2` }),
      makeRedirect(`${SITE}/old-blog`, `${SITE}/blog`),
      makePage({ url: `${SITE}/blog` }),
      makePage({ url: `${SITE}/contact`, status: 404, is_html: true }),
      makeRedirect(`${SITE}/press`, `${SITE}/gone`, { final_status: 410 }),
    ],
  });
  const result = comparePages(base, current, IDS);
  assert.equal(result.base_pages, 6, 'a redirect of the older crawl is not one of its pages');
  assert.equal(result.current_pages, 4);
  assert.equal(result.kept, 3);
  assert.deepEqual(result.redirected, [{ path: '/old-blog', to: `${SITE}/blog` }]);
  assert.deepEqual(result.failing, [{ path: '/contact', status: 404 }, { path: '/press', status: 410 }]);
  assert.deepEqual(result.not_reached, []);
  assert.deepEqual(result.added, ['/blog']);
  assert.deepEqual(result.notes, []);
});

test('a move to another domain compares the same paths, and says what is not tested', () => {
  const base = makeCrawl({ pages: [makePage({ url: `${SITE}/` }), makePage({ url: `${SITE}/services` }), makePage({ url: `${SITE}/team` })], truncated: true });
  const current = makeCrawl({
    site_origin: 'https://new.example',
    pages: [makePage({ url: 'https://new.example/' }), makePage({ url: 'https://new.example/services' })],
    truncated: true,
  });
  const result = comparePages(base, current, IDS);
  assert.equal(result.kept, 2);
  assert.deepEqual(result.not_reached, ['/team']);
  const notes = result.notes.join('\n');
  assert.match(notes, /The crawls are of https:\/\/example\.test and https:\/\/new\.example; pages are compared by path\. Whether the old addresses on https:\/\/example\.test redirect is not tested/);
  assert.match(notes, /The crawl of run r2 stopped at its limit/);
  assert.match(notes, /The crawl of run r1 stopped at its limit/);
  assert.match(notes, /A page not reached was not requested by the newer crawl/);
});

test('pathOf keeps the query and falls back to the text when it is not an address', () => {
  assert.equal(pathOf('https://example.test/a/b?c=1#top'), '/a/b?c=1');
  assert.equal(pathOf('not a url'), 'not a url');
});
