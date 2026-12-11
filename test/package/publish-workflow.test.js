// The workflow that publishes the npm package runs only for a version tag,
// proves itself to npm with GitHub's OpenID Connect token (no stored token),
// and publishes plugin/ with provenance.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const WORKFLOW = readFileSync(new URL('../../.github/workflows/publish-npm.yml', import.meta.url), 'utf8');
/** The workflow without its comments. */
const CODE = WORKFLOW.split('\n').map((line) => line.replace(/(^|\s)#.*$/, '')).filter((line) => line.trim() !== '').join('\n');

/** The lines of a top-level key's block, without the key. @param {string} key */
function block(key) {
  const lines = CODE.split('\n');
  const start = lines.indexOf(`${key}:`);
  assert.notEqual(start, -1, `the workflow has ${key}`);
  const end = lines.findIndex((line, index) => index > start && /^\S/.test(line));
  return lines.slice(start + 1, end === -1 ? undefined : end).join('\n');
}

test('the publish workflow starts only on a pushed version tag or by hand', () => {
  assert.equal(block('on'), "  push:\n    tags: ['v*.*.*']\n  workflow_dispatch:");
  assert.doesNotMatch(CODE, /pull_request|branches:|schedule:|workflow_run:/);
});

test('a run by hand on a branch, or a tag that is not the package version, stops before publishing', () => {
  const tagCheck = CODE.indexOf('if [ "$REF_TYPE" != "tag" ]');
  const versionCheck = CODE.indexOf('if [ "$TAG" != "v$VERSION" ]');
  const publish = CODE.indexOf('npm publish');
  assert.ok(tagCheck !== -1 && versionCheck !== -1 && publish !== -1);
  assert.ok(tagCheck < publish && versionCheck < publish);
  assert.match(CODE, /VERSION="\$\(node -p "require\('\.\/plugin\/package\.json'\)\.version"\)"/);
});

test('the workflow uses trusted publishing with provenance and no stored token', () => {
  assert.match(block('permissions'), /^ {2}contents: read$/);
  assert.match(CODE, /id-token: write/);
  assert.doesNotMatch(CODE, /secrets\.|NODE_AUTH_TOKEN|NPM_TOKEN|_authToken/);
  assert.match(CODE, /npm install --global npm@11\.\d+\.\d+/, 'trusted publishing needs npm 11.5.1 or later, pinned');
  assert.match(CODE, /working-directory: plugin\n\s+run: npm publish --provenance --access public --ignore-scripts/);
});

test('the workflow tests before it publishes, and its actions are pinned to commits', () => {
  assert.ok(CODE.indexOf('run: npm test') < CODE.indexOf('npm publish'));
  for (const [, ref] of CODE.matchAll(/uses: [^@\s]+@(\S+)/g)) assert.match(ref, /^[0-9a-f]{40}$/);
});

test('a tag on a commit that is not on main stops before publishing', () => {
  assert.match(CODE, /fetch-depth: 0/);
  assert.match(CODE, /git merge-base --is-ancestor HEAD origin\/main/);
  assert.ok(CODE.indexOf('merge-base --is-ancestor') < CODE.indexOf('npm publish'));
});
