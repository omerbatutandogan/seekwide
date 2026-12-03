// util/sign-on.js: whether a URL path names a sign-on page.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { namesSignOn, pathWords } from '../../plugin/server/src/util/sign-on.js';

test('paths are read as words, split at non-letters and at a change to upper case', () => {
  assert.deepEqual(pathWords('/saml2/idp/SSOService.php'), ['saml2', 'idp', 'ssoservice', 'php']);
  assert.deepEqual(pathWords('/customerAuthentication/Login'), ['customer', 'authentication', 'login']);
  assert.deepEqual(pathWords('/bad%E0'), ['bad', 'e0']);
});

test('a sign-on word or pair names a sign-on page', () => {
  for (const path of ['/login', '/5551234/account', '/auth/sign-in', '/wp-login.php', '/my-account/', '/en/accounts/password/reset', '/giris']) {
    assert.equal(namesSignOn(path), true, path);
  }
});

test('other paths do not name a sign-on page', () => {
  for (const path of ['/', '/collections/sale', '/accountants', '/signing-day', '/checkout', '/blog/logging-tips']) {
    assert.equal(namesSignOn(path), false, path);
  }
});
