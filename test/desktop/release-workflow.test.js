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

test('the bundle is built with read access only, and the job that can write runs no package code', () => {
  assert.match(CODE, /^permissions:\n {2}contents: read$/m);
  const jobPermissions = [...CODE.matchAll(/^ {4}permissions:\n((?: {6}.+\n?)+)/gm)].map((match) => match[1].trim());
  assert.deepEqual(jobPermissions, ['contents: read', 'contents: write']);
  assert.doesNotMatch(CODE, /secrets\.|id-token/);
  const attach = CODE.slice(CODE.indexOf('\n  attach:'));
  const build = CODE.slice(0, CODE.indexOf('\n  attach:'));
  assert.match(attach, /needs: build/);
  assert.match(attach, /GH_TOKEN: \$\{\{ github\.token \}\}/);
  assert.doesNotMatch(build, /GH_TOKEN|github\.token/);
  // The write job checks nothing out and runs no npm, node or package script: only the artifact and gh.
  assert.doesNotMatch(attach, /checkout|setup-node|\bnpm\b|\bnode\b|npx/);
  for (const [, action] of attach.matchAll(/uses: ([^@\s]+)@/g)) assert.equal(action, 'actions/download-artifact');
});

test('the bundle is built with the locked mcpb, checked, then attached; a release is created only when the tag has none', () => {
  const lock = CODE.indexOf('working-directory: desktop\n        run: npm ci --ignore-scripts');
  const build = CODE.indexOf('run: npm run build:mcpb');
  const check = CODE.indexOf('run: npm run test:mcpb');
  const upload = CODE.indexOf('gh release upload "$TAG" "dist/seekwide-$VERSION.mcpb"');
  assert.ok(lock !== -1 && lock < build && build < check && check < upload);
  assert.match(CODE, /if ! gh release view "\$TAG"[^\n]*\n\s+gh release create "\$TAG"[^\n]*--verify-tag/);
  for (const [, ref] of CODE.matchAll(/uses: [^@\s]+@(\S+)/g)) assert.match(ref, /^[0-9a-f]{40}$/);
  assert.doesNotMatch(CODE, /npm exec|npx /);
});

test('mcpb is locked with every dependency and installs no scripts', () => {
  const lock = JSON.parse(readFileSync(new URL('../../desktop/package-lock.json', import.meta.url), 'utf8'));
  const manifest = JSON.parse(readFileSync(new URL('../../desktop/package.json', import.meta.url), 'utf8'));
  assert.equal(manifest.devDependencies['@anthropic-ai/mcpb'], '2.1.2', 'an exact version');
  const packages = Object.entries(lock.packages).filter(([name]) => name !== '');
  assert.ok(packages.length > 0);
  for (const [name, entry] of packages) {
    assert.match(String(entry.integrity), /^sha512-/, `${name} has an integrity hash`);
    assert.match(String(entry.resolved), /^https:\/\/registry\.npmjs\.org\//, `${name} comes from the npm registry`);
    assert.notEqual(entry.hasInstallScript, true, `${name} has no install script`);
  }
});
