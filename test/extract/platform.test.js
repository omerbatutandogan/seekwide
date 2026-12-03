import assert from 'node:assert/strict';
import { test } from 'node:test';

import { extractPage } from '../../plugin/server/src/extract/page.js';
import { PLATFORM_SIGNS, platformSummary } from '../../plugin/server/src/extract/platform.js';
import { makeFetch, makeInput } from './fetch-result.js';

/** @param {string} head @param {string} [body] @param {string} [htmlAttributes] */
const signs = (head, body = '<p>Text</p>', htmlAttributes = '') =>
  extractPage(makeInput(makeFetch({ html: `<!doctype html><html${htmlAttributes}><head><title>T</title>${head}</head><body>${body}</body></html>` }))).platform_signs;

test('each platform sign is read from the generator tag, an attribute of <html>, or the address of a script, style or image', () => {
  assert.deepEqual(signs('<meta name="generator" content="WordPress 6.5.2">', '<img src="/wp-content/uploads/a.jpg" alt="">'), ['wordpress.generator', 'wordpress.paths']);
  assert.deepEqual(signs('<script src="https://cdn.example.net/wp-includes/js/jquery.js"></script>'), ['wordpress.paths']);
  assert.deepEqual(signs('<link rel="stylesheet" href="//cdn.shopify.com/s/files/1/theme.css">'), ['shopify.assets']);
  assert.deepEqual(signs('', '<img src="/cdn/shop/files/logo.png" alt="Logo">'), ['shopify.assets']);
  assert.deepEqual(signs('<meta name="Generator" content="Wix.com Website Builder"><script src="https://static.parastorage.com/services/x.js"></script>'), ['wix.generator', 'wix.assets']);
  assert.deepEqual(signs('<script src="https://assets.squarespace.com/universal/scripts.js"></script>'), ['squarespace.assets']);
  assert.deepEqual(signs('<meta name="generator" content="Webflow"><link href="https://cdn.prod.website-files.com/x/site.css" rel="stylesheet">', '<p>T</p>', ' data-wf-site="abc"'),
    ['webflow.generator', 'webflow.site_attribute', 'webflow.assets']);
  assert.deepEqual(signs('<script src="/_next/static/chunks/main.js"></script>'), ['nextjs.assets']);
});

test('a page without a sign has no platform_signs, and look-alikes are not signs', () => {
  assert.equal(signs('<meta name="generator" content="Joomla! - Open Source Content Management">'), undefined);
  assert.equal(signs('<script src="https://cdn.shopify.com.example.net/x.js"></script><script src="https://notcdn-shopify.com/x.js"></script>'), undefined);
  assert.equal(signs('<meta name="description" content="WordPress tips">', '<a href="/wp-content/guide">Guide</a><img src="javascript:alert(1)" alt="">'), undefined);
  assert.equal(signs('<meta name="generator" content="Not WordPress">'), undefined);
  assert.equal(signs('<p>No head content</p>'), undefined);
});

test('the summary counts the pages per platform, most pages first, and ignores ids it does not know', () => {
  const summary = platformSummary([
    { platform_signs: ['wordpress.paths'] }, { platform_signs: ['wordpress.generator', 'wordpress.paths', 'nextjs.assets'] },
    { platform_signs: ['nextjs.assets'] }, { platform_signs: ['nextjs.assets', 'made.up'] }, {},
  ]);
  assert.deepEqual(summary, {
    pages_read: 5,
    platforms: [
      { platform: 'nextjs', pages: 3, signs: ['nextjs.assets'] },
      { platform: 'wordpress', pages: 2, signs: ['wordpress.generator', 'wordpress.paths'] },
    ],
  });
  assert.deepEqual(platformSummary([{ platform_signs: ['shopify.assets'] }, { platform_signs: ['wix.assets'] }]).platforms.map((p) => p.platform), ['shopify', 'wix'], 'a tie keeps the contract order');
  assert.deepEqual(platformSummary([]), { pages_read: 0, platforms: [] });
});

test('every sign names a platform the profile accepts', async () => {
  const { PLATFORMS } = await import('../../plugin/server/src/store/profile-validate.js');
  for (const sign of PLATFORM_SIGNS) assert.ok(PLATFORMS.includes(sign.split('.', 1)[0]), sign);
});
