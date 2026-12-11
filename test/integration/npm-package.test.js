// The npm package as a user gets it: packed from plugin/, installed into an
// empty folder and started through its `bin`. It must answer like the server
// run from the repository, with the same tools, prompts and prompt texts.
//
// No registry is asked. The package's locked dependencies (parse5 and what it
// needs) are packed from plugin/node_modules and installed next to it with
// --offline, so the installed tree is the one plugin/package-lock.json locks.
// On POSIX the server is started through node_modules/.bin/seekwide, the link
// npm makes for `bin`; on Windows npm makes a .cmd shim there, which Node.js
// starts only through a shell, so the test checks that the shim exists and
// starts `node <installed>/server/src/index.js`, which is what the shim runs.

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, afterEach, before, test } from 'node:test';

import { npm } from '../helpers/npm.js';
import { startProcess, stopAll } from '../helpers/server-process.js';

const PLUGIN = fileURLToPath(new URL('../../plugin', import.meta.url));
const WINDOWS = process.platform === 'win32';

/** @type {string} */
let tmp;
/** @type {string} */
let installed;
/** @type {string[]} */
let command;

/** Pack a folder into `dest` and return the tarball's path. @param {string} folder @param {string} dest */
function packInto(folder, dest) {
  const [result] = JSON.parse(npm(['pack', '--json', '--ignore-scripts', '--pack-destination', dest], folder));
  return path.join(dest, result.filename);
}

before(() => {
  tmp = mkdtempSync(path.join(os.tmpdir(), 'seekwide-npm-'));
  const tarballs = path.join(tmp, 'tarballs');
  const app = path.join(tmp, 'app');
  mkdirSync(tarballs);
  mkdirSync(app);
  const lock = JSON.parse(readFileSync(path.join(PLUGIN, 'package-lock.json'), 'utf8'));
  const dependencies = Object.keys(lock.packages).filter((key) => key.startsWith('node_modules/'));
  const packed = [packInto(PLUGIN, tarballs), ...dependencies.map((key) => packInto(path.join(PLUGIN, key), tarballs))];
  writeFileSync(path.join(app, 'package.json'), '{"name":"seekwide-install-test","private":true}\n');
  npm(['install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund', '--no-package-lock', ...packed], app);
  installed = path.join(app, 'node_modules', 'seekwide');
  if (WINDOWS) {
    assert.ok(existsSync(path.join(app, 'node_modules', '.bin', 'seekwide.cmd')), 'npm made the Windows shim for bin');
    command = [process.execPath, path.join(installed, 'server', 'src', 'index.js')];
  } else {
    command = [path.join(app, 'node_modules', '.bin', 'seekwide')];
  }
});
afterEach(stopAll);
after(() => {
  if (tmp) rmSync(tmp, { recursive: true, force: true });
});

/**
 * What a client that lists prompts learns from a server: the handshake, the
 * tool list, the prompt list and every prompt's text.
 * @param {string[]|undefined} entry  Program and arguments; undefined for the repository's server.
 */
async function surface(entry) {
  const project = mkdtempSync(path.join(tmp, 'project-'));
  const server = startProcess(project, { SEEKWIDE_DATA_DIR: path.join(project, 'data'), SEEKWIDE_PROJECT_DIR: project }, entry ? { command: entry } : {});
  const init = await server.request({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'npm-package-test', version: '1.0.0' } } });
  server.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  const tools = await server.request({ id: 2, method: 'tools/list', params: {} });
  const prompts = await server.request({ id: 3, method: 'prompts/list', params: {} });
  /** @type {Record<string, unknown>} */
  const texts = {};
  let id = 4;
  for (const prompt of prompts.result.prompts) {
    const got = await server.request({ id: id++, method: 'prompts/get', params: { name: prompt.name, arguments: { arguments: 'https://example.com' } } });
    assert.equal(got.error, undefined, `prompts/get ${prompt.name}`);
    texts[prompt.name] = got.result;
  }
  const runs = await server.request({ id: id++, method: 'tools/call', params: { name: 'runs_list', arguments: {} } });
  await server.close();
  return { init: init.result, tools: tools.result, prompts: prompts.result, texts, runs: { isError: runs.result.isError, project: JSON.parse(runs.result.content[0].text).project_dir === project } };
}

test('the installed package starts through its bin and answers like the server in the repository', { timeout: 120_000 }, async () => {
  const fromPackage = await surface(command);
  const fromRepository = await surface(undefined);
  assert.ok(fromPackage.tools.tools.length > 0);
  assert.ok(fromPackage.prompts.prompts.length > 0);
  assert.equal(fromPackage.init.serverInfo.name, 'seekwide');
  assert.equal(fromPackage.init.serverInfo.version, JSON.parse(readFileSync(path.join(installed, 'package.json'), 'utf8')).version);
  assert.deepEqual(fromPackage.init, fromRepository.init);
  assert.deepEqual(fromPackage.tools, fromRepository.tools);
  assert.deepEqual(fromPackage.prompts, fromRepository.prompts);
  assert.deepEqual(fromPackage.texts, fromRepository.texts);
  // The project folder comes from SEEKWIDE_PROJECT_DIR, as outside Claude Code.
  assert.deepEqual(fromPackage.runs, { isError: undefined, project: true });
});
