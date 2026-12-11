// The workflow that attaches the Claude Desktop bundle to a GitHub release runs
// only for a version tag, checks the bundle before it uploads it, and has the
// default token with write access to the repository's contents and nothing more.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const WORKFLOW = readFileSync(new URL('../../.github/workflows/release-assets.yml', import.meta.url), 'utf8');
/** The workflow without its comments. */
const CODE = WORKFLOW.split('\n').map((line) => line.replace(/(^|\s)#.*$/, '')).filter((line) => line.trim() !== '').join('\n');

test('the release workflow starts only on a pushed version tag or by hand', () => {
  assert.match(CODE, /^on:\n {2}push:\n {4}tags: \['v\*\.\*\.\*'\]\n {2}workflow_dispatch:\n(?=\S)/m);
  assert.doesNotMatch(CODE, /pull_request|branches:|schedule:|workflow_run:/);
  assert.ok(CODE.indexOf('if [ "$REF_TYPE" != "tag" ]') < CODE.indexOf('npm run build:mcpb'));
  assert.ok(CODE.indexOf('if [ "$TAG" != "v$VERSION" ]') < CODE.indexOf('npm run build:mcpb'));
});

test('the release workflow uses the default token, with contents: write only', () => {
  assert.match(CODE, /^permissions:\n {2}contents: read$/m);
  const jobPermissions = [...CODE.matchAll(/^ {4}permissions:\n((?: {6}.+\n?)+)/gm)].map((match) => match[1].trim());
  assert.deepEqual(jobPermissions, ['contents: write']);
  assert.doesNotMatch(CODE, /secrets\.|id-token/);
  assert.match(CODE, /GH_TOKEN: \$\{\{ github\.token \}\}/);
});

test('the bundle is built, checked, then attached; a release is created only when the tag has none', () => {
  const build = CODE.indexOf('run: npm run build:mcpb');
  const check = CODE.indexOf('run: npm run test:mcpb');
  const upload = CODE.indexOf('gh release upload "$TAG" "dist/seekwide-$VERSION.mcpb"');
  assert.ok(build !== -1 && build < check && check < upload);
  assert.match(CODE, /if ! gh release view "\$TAG"[^\n]*\n\s+gh release create "\$TAG"[^\n]*--verify-tag/);
  for (const [, ref] of CODE.matchAll(/uses: [^@\s]+@(\S+)/g)) assert.match(ref, /^[0-9a-f]{40}$/);
});
