import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cleanVersion, compareVersions, versionParts } from '../../plugin/server/src/util/php-version.js';

test('versions are cut into parts as PHP does', () => {
  assert.deepEqual(versionParts('4.3.2RC1'), ['4', '3', '2', 'RC', '1']);
  assert.deepEqual(versionParts('1.0-beta_2+build'), ['1', '0', 'beta', '2', 'build']);
  assert.deepEqual(versionParts('1..2'), ['1', '2']);
});

test('compareVersions orders versions as PHP version_compare does', () => {
  /** @type {[string, string, number][]} */
  const cases = [
    ['1.0', '1.0', 0], ['1.0', '1.0.0', -1], ['1.0.0', '1.0.1', -1], ['1.10', '1.9', 1], ['6.4.2', '6.4.10', -1],
    ['1.0RC1', '1.0', -1], ['1.0', '1.0pl1', -1], ['1.0-dev', '1.0-alpha', -1], ['1.0a', '1.0b', -1], ['1.0beta', '1.0RC1', -1],
    ['1.0.0', '1.0', 1], ['01.2', '1.2', 0], ['99999999999999999999.1', '99999999999999999999.0', 1], ['1.0-foo', '1.0-dev', -1],
  ];
  for (const [a, b, expected] of cases) {
    assert.equal(compareVersions(a, b), expected, `${a} vs ${b}`);
    assert.equal(compareVersions(b, a), 0 - expected || 0, `${b} vs ${a}`);
  }
});

test('cleanVersion keeps version numbers and drops anything else', () => {
  assert.equal(cleanVersion(' 6.4.2 '), '6.4.2');
  assert.equal(cleanVersion('5.9-RC1'), '5.9-RC1');
  for (const value of ['trunk', '', null, undefined, 'v1.2', '1.2 beta', 'x'.repeat(50), '1'.repeat(41)]) assert.equal(cleanVersion(value), null, String(value));
});
