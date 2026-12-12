// The npm package `seekwide`, built from plugin/: what `npm pack` puts in it.
// The server reads its code, its data files, the skills and the references
// (the prompts are built from them) at run time; nothing else belongs in it.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

import { npm } from '../helpers/npm.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const PLUGIN = path.join(ROOT, 'plugin');
/** The folders the server reads at run time, from plugin/. */
const RUNTIME_FOLDERS = ['server/src', 'server/data', 'skills', 'references'];
/** Files npm adds to every package, and the two the package names itself. */
const TOP_FILES = ['LICENSE', 'README.md', 'package.json'];
/** Ceilings well above 0.22.0's package (787 KB packed, 2.7 MB unpacked, 339 files). */
const MAX_PACKED_BYTES = 1.5 * 1024 * 1024;
const MAX_UNPACKED_BYTES = 5 * 1024 * 1024;
const MAX_FILES = 512;
/** The largest single file the plugin directory rules allow for text (scripts/check-directory-rules.js). */
const MAX_FILE_BYTES = 256 * 1024;

const pkg = JSON.parse(readFileSync(path.join(PLUGIN, 'package.json'), 'utf8'));

/** Every file under a folder of plugin/, as a path from plugin/ with forward slashes. @param {string} folder */
function filesUnder(folder) {
  return readdirSync(path.join(PLUGIN, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(PLUGIN, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'));
}

/** @type {{files: {path: string, size: number}[], size: number, unpackedSize: number, entryCount: number}} */
let packed;
/** `npm pack --dry-run` once for every test here; it writes nothing. */
function pack() {
  packed ??= JSON.parse(npm(['pack', '--dry-run', '--json', '--ignore-scripts'], PLUGIN))[0];
  return packed;
}

test('the package holds every file the server reads at run time and nothing else', () => {
  const files = pack().files.map((file) => file.path).sort();
  const expected = [...RUNTIME_FOLDERS.flatMap(filesUnder).filter((file) => !file.split('/').some((part) => part.startsWith('.'))), ...TOP_FILES].sort();
  assert.deepEqual(files, expected);
});

test('the package holds no tests, audit data, dependencies, dotfiles or Claude Code-only files', () => {
  for (const { path: file } of pack().files) {
    const parts = file.split('/');
    assert.ok(!parts.some((part) => part.startsWith('.')), `${file} is a dotfile or lies in a dot folder`);
    assert.ok(!parts.includes('node_modules'), `${file} is a dependency`);
    assert.ok(!/(^|\/)(test|tests|fixtures|evals)\//.test(file) && !/\.test\.js$/.test(file), `${file} is a test`);
    assert.ok(!['hooks', '.claude-plugin', '.mcp.json', 'package-lock.json'].includes(parts[0]), `${file} is for Claude Code or development only`);
  }
});

test('the package stays small', () => {
  const { files, size, unpackedSize, entryCount } = pack();
  assert.ok(size < MAX_PACKED_BYTES, `packed size ${size} bytes`);
  assert.ok(unpackedSize < MAX_UNPACKED_BYTES, `unpacked size ${unpackedSize} bytes`);
  assert.ok(entryCount < MAX_FILES, `${entryCount} files`);
  for (const file of files) assert.ok(file.size <= MAX_FILE_BYTES, `${file.path} is ${file.size} bytes`);
});

test('package.json makes a public package with one exact dependency and a bin that starts the server', () => {
  assert.equal(pkg.name, 'seekwide');
  assert.equal(pkg.private, undefined, 'a private package cannot be published');
  assert.deepEqual(Object.keys(pkg.dependencies), ['parse5']);
  assert.match(pkg.dependencies.parse5, /^\d+\.\d+\.\d+$/, 'parse5 is pinned to an exact version');
  assert.equal(pkg.devDependencies, undefined);
  assert.equal(pkg.engines.node, '>=22');
  assert.equal(pkg.scripts, undefined, 'the package runs no install scripts of its own');
  assert.deepEqual(pkg.bin, { seekwide: 'server/src/index.js' });
  assert.equal(pkg.repository.directory, 'plugin');
  assert.ok(pack().files.some((file) => file.path === pkg.bin.seekwide));
  // npm makes the bin executable on POSIX and runs it through this line.
  assert.equal(readFileSync(path.join(PLUGIN, pkg.bin.seekwide), 'utf8').split('\n')[0], '#!/usr/bin/env node');
});

test('the lockfile names the same package, version and bin', () => {
  const lock = JSON.parse(readFileSync(path.join(PLUGIN, 'package-lock.json'), 'utf8'));
  assert.equal(lock.name, pkg.name);
  assert.equal(lock.version, pkg.version);
  assert.deepEqual(lock.packages[''].bin, pkg.bin);
  assert.deepEqual(lock.packages[''].dependencies, pkg.dependencies);
});

test('the setup pages pin the version in plugin/package.json', () => {
  for (const doc of ['README.md', 'docs/OTHER-CLIENTS.md', 'plugin/README.md']) {
    const pins = [...readFileSync(path.join(ROOT, doc), 'utf8').matchAll(/\bseekwide@(\d+\.\d+\.\d+)/g)].map((match) => match[1]);
    assert.ok(pins.length > 0, `${doc} pins a version`);
    for (const pin of pins) assert.equal(pin, pkg.version, `${doc} pins seekwide@${pin}; plugin/package.json is ${pkg.version}`);
  }
});
