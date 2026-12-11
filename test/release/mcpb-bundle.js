// The Claude Desktop bundle as the release workflow builds it. This test needs
// the npm registry (or npm's cache) for parse5 and @anthropic-ai/mcpb, so it is
// not part of `npm test`, whose tests stay on 127.0.0.1: run it with
// `npm run test:mcpb`. The release workflow runs it before it attaches the
// bundle to a release.

import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, afterEach, before, test } from 'node:test';

import { buildMcpb } from '../../scripts/build-mcpb.js';
import { MCPB_PACKAGE, PLUGIN, serverTools } from '../../scripts/mcpb-manifest.js';
import { npm } from '../helpers/npm.js';
import { ENTRY, startProcess, stopAll } from '../helpers/server-process.js';

/** @type {string} */
let tmp;
/** @type {string} */
let bundle;
/** @type {string} */
let unpacked;

before(async () => {
  tmp = mkdtempSync(path.join(os.tmpdir(), 'seekwide-mcpb-bundle-'));
  bundle = await buildMcpb(path.join(tmp, 'dist'));
  unpacked = path.join(tmp, 'unpacked');
  npm(['exec', '--yes', `--package=${MCPB_PACKAGE}`, '--', 'mcpb', 'unpack', bundle, unpacked], tmp);
});
afterEach(stopAll);
after(() => {
  if (tmp) rmSync(tmp, { recursive: true, force: true });
});

/** Every file under a folder, as a path from it with forward slashes. @param {string} dir */
function filesUnder(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    .sort();
}

test('the bundle is named after the version and holds the npm package, its locked dependencies, the manifest and the icon', () => {
  const pkg = JSON.parse(readFileSync(path.join(PLUGIN, 'package.json'), 'utf8'));
  assert.equal(path.basename(bundle), `seekwide-${pkg.version}.mcpb`);
  const files = filesUnder(unpacked);
  const [packed] = JSON.parse(npm(['pack', '--dry-run', '--json', '--ignore-scripts'], PLUGIN));
  const expected = [...packed.files.map((/** @type {{path: string}} */ file) => file.path), 'icon.png', 'manifest.json'].sort();
  assert.deepEqual(files.filter((file) => !file.startsWith('node_modules/')), expected);

  const lock = JSON.parse(readFileSync(path.join(PLUGIN, 'package-lock.json'), 'utf8'));
  const locked = Object.keys(lock.packages).filter((key) => key.startsWith('node_modules/')).sort();
  const installed = [...new Set(files.filter((file) => file.startsWith('node_modules/')).map((file) => file.split('/').slice(0, 2).join('/')))].sort();
  assert.deepEqual(installed, locked);
  for (const key of locked) {
    assert.equal(JSON.parse(readFileSync(path.join(unpacked, key, 'package.json'), 'utf8')).version, lock.packages[key].version, key);
  }
});

test("the bundle's manifest has the package version and the server's tools", async () => {
  const manifest = JSON.parse(readFileSync(path.join(unpacked, 'manifest.json'), 'utf8'));
  assert.equal(manifest.version, JSON.parse(readFileSync(path.join(PLUGIN, 'package.json'), 'utf8')).version);
  assert.deepEqual(manifest.tools, await serverTools(ENTRY));
});

test('the unpacked server, with the project folder left as its placeholder, asks for a folder; with one, it uses it', { timeout: 60_000 }, async () => {
  const entry = path.join(unpacked, 'server', 'src', 'index.js');
  const manifest = JSON.parse(readFileSync(path.join(unpacked, 'manifest.json'), 'utf8'));
  const env = /** @type {Record<string, string>} */ (manifest.server.mcp_config.env);
  const init = { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'mcpb-bundle-test', version: '1.0.0' } };

  const empty = startProcess(tmp, { SEEKWIDE_DATA_DIR: path.join(tmp, 'data'), ...env }, { command: [process.execPath, entry] });
  await empty.request({ id: 1, method: 'initialize', params: init });
  const refused = await empty.request({ id: 2, method: 'tools/call', params: { name: 'runs_list', arguments: {} } });
  await empty.close();
  assert.equal(refused.result.isError, true);
  assert.match(refused.result.content[0].text, /No project folder is set/);

  const project = mkdtempSync(path.join(tmp, 'project-'));
  const set = startProcess(tmp, { SEEKWIDE_DATA_DIR: path.join(tmp, 'data'), ...env, SEEKWIDE_PROJECT_DIR: project }, { command: [process.execPath, entry] });
  await set.request({ id: 1, method: 'initialize', params: init });
  const runs = await set.request({ id: 2, method: 'tools/call', params: { name: 'runs_list', arguments: {} } });
  await set.close();
  assert.equal(runs.result.isError, undefined, runs.result.content[0].text);
  assert.equal(JSON.parse(runs.result.content[0].text).project_dir, path.normalize(project));
  assert.equal(existsSync(path.join(tmp, '.seekwide')), false);
});
