// The Claude Desktop extension's manifest template (desktop/manifest.json) and
// the manifest the build writes from it (scripts/mcpb-manifest.js). No network:
// the bundle itself is built and checked by test/release/mcpb-bundle.js, which
// needs the npm registry and runs in the release workflow.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, afterEach, test } from 'node:test';

import { defaultProjectDir, googleApiKeySetting, wordfenceApiKeySetting } from '../../plugin/server/src/config.js';
import { settingValue } from '../../plugin/server/src/tools/common.js';
import { packageEntries } from '../../scripts/build-mcpb.js';
import { ICON_FILE, PLUGIN, ROOT, buildManifest, packageVersion, readTemplate, serverTools } from '../../scripts/mcpb-manifest.js';
import { ENTRY, startProcess, stopAll } from '../helpers/server-process.js';

const template = /** @type {any} */ (readTemplate());
const pkg = JSON.parse(readFileSync(path.join(PLUGIN, 'package.json'), 'utf8'));
const BUILD_SCRIPT = path.join(ROOT, 'scripts', 'build-mcpb.js');
const env = /** @type {Record<string, string>} */ (template.server.mcp_config.env);

/**
 * Variables the server reads that the extension does not set, and why.
 * Every other SEEKWIDE_ variable the server reads must have a setting.
 */
const NOT_SETTINGS = {
  SEEKWIDE_PROMPTS: 'Claude Code turns prompts off with it; other clients get them',
  SEEKWIDE_CLIENT: 'tells the server it runs under Claude Code',
  SEEKWIDE_DATA_DIR: 'the crawl cache; the per-user default (~/.cache/seekwide) serves Desktop',
  SEEKWIDE_LOG: 'the log level, for debugging by hand',
};

/** @type {string[]} */
const cleanup = [];
afterEach(stopAll);
after(() => {
  for (const dir of cleanup) rmSync(dir, { recursive: true, force: true });
});

/** Every SEEKWIDE_ variable the server's code reads from an environment. */
function variablesRead() {
  const names = new Set();
  const src = path.join(PLUGIN, 'server', 'src');
  for (const entry of readdirSync(src, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.js')) continue;
    const text = readFileSync(path.join(entry.parentPath, entry.name), 'utf8');
    for (const match of text.matchAll(/\benv\.(SEEKWIDE_[A-Z_]+)/g)) names.add(match[1]);
  }
  return names;
}

test('the template uses the current MCPB manifest version and leaves the version and tools to the build', () => {
  assert.equal(template.manifest_version, '0.3');
  assert.equal(template.name, 'seekwide');
  assert.equal(template.display_name, 'Seekwide');
  assert.equal(template.version, undefined);
  assert.equal(template.tools, undefined);
  assert.equal(template.license, 'MIT');
  assert.equal(template.prompts, undefined, 'MCPB prompts need a fixed text; the server builds its prompts from the skills');
  assert.equal(template.prompts_generated, true);
  assert.doesNotMatch(`${template.description} ${template.long_description}`, /Claude Code|\/seekwide:/);
  assert.equal(template.icon, 'icon.png');
  assert.ok(existsSync(ICON_FILE));
});

test('the server starts as the npm bin does, with node and the bundled entry point', () => {
  assert.equal(template.server.type, 'node');
  assert.equal(template.server.entry_point, pkg.bin.seekwide);
  assert.equal(template.server.mcp_config.command, 'node');
  assert.deepEqual(template.server.mcp_config.args, [`\${__dirname}/${pkg.bin.seekwide}`]);
  assert.deepEqual(template.compatibility, { platforms: ['darwin', 'win32', 'linux'], runtimes: { node: '>=22.0.0' } });
  assert.equal(pkg.engines.node, '>=22');
});

test('every placeholder in the template is ${__dirname} or a setting the template defines', () => {
  const placeholders = [...JSON.stringify(template).matchAll(/\$\{([^}]*)\}/g)].map((match) => match[1]);
  assert.ok(placeholders.length > 0);
  for (const name of placeholders) {
    if (name === '__dirname') continue;
    const key = /^user_config\.([a-z_]+)$/.exec(name)?.[1];
    assert.ok(key && key in template.user_config, `\${${name}} is not a setting of the template`);
  }
});

test('each SEEKWIDE_ variable the server reads outside Claude Code has a setting, and each setting is used once', () => {
  const expected = [...variablesRead()].filter((name) => !(name in NOT_SETTINGS)).sort();
  assert.deepEqual(Object.keys(env).sort(), expected);
  for (const name of Object.keys(NOT_SETTINGS)) assert.ok(variablesRead().has(name), `${name} is no longer read; drop it from NOT_SETTINGS`);
  assert.deepEqual(env, {
    SEEKWIDE_PROJECT_DIR: '${user_config.project_dir}',
    SEEKWIDE_GOOGLE_API_KEY: '${user_config.google_api_key}',
    SEEKWIDE_WORDFENCE_API_KEY: '${user_config.wordfence_api_key}',
    SEEKWIDE_REPORT_BRAND: '${user_config.report_brand_name}',
    SEEKWIDE_REPORT_LOGO: '${user_config.report_logo_path}',
  });
  const used = Object.values(env).map((value) => value.slice('${user_config.'.length, -1)).sort();
  assert.deepEqual(used, Object.keys(template.user_config).sort());
});

test('the settings form: a required project folder, optional keys kept as sensitive, brand and logo', () => {
  const config = template.user_config;
  assert.deepEqual({ type: config.project_dir.type, required: config.project_dir.required }, { type: 'directory', required: true });
  assert.match(config.project_dir.description, /\.seekwide/);
  assert.match(config.project_dir.description, /one folder per site/i);
  for (const key of ['google_api_key', 'wordfence_api_key']) {
    assert.deepEqual({ type: config[key].type, sensitive: config[key].sensitive, required: config[key].required }, { type: 'string', sensitive: true, required: false }, key);
  }
  assert.deepEqual({ type: config.report_brand_name.type, required: config.report_brand_name.required }, { type: 'string', required: false });
  assert.deepEqual({ type: config.report_logo_path.type, required: config.report_logo_path.required }, { type: 'file', required: false });
});

test('a setting left empty, or passed on as its unfilled placeholder, counts as not set', () => {
  for (const value of ['', env.SEEKWIDE_PROJECT_DIR]) assert.equal(defaultProjectDir({ SEEKWIDE_PROJECT_DIR: value }, () => '/'), null);
  for (const value of ['', env.SEEKWIDE_GOOGLE_API_KEY]) assert.deepEqual(googleApiKeySetting({ SEEKWIDE_GOOGLE_API_KEY: value }), { key: null, unusable: false });
  for (const value of ['', env.SEEKWIDE_WORDFENCE_API_KEY]) assert.deepEqual(wordfenceApiKeySetting({ SEEKWIDE_WORDFENCE_API_KEY: value }), { key: null, unusable: false });
  for (const value of ['', env.SEEKWIDE_REPORT_BRAND, env.SEEKWIDE_REPORT_LOGO]) assert.equal(settingValue(value), undefined);
});

test('the privacy policies cover the services plugin.json names as fixed hosts', () => {
  const hosts = JSON.parse(readFileSync(path.join(PLUGIN, '.claude-plugin', 'plugin.json'), 'utf8')).network.hosts;
  assert.deepEqual(hosts, ['pagespeedonline.googleapis.com', 'chromeuxreport.googleapis.com', 'www.wordfence.com']);
  assert.deepEqual(template.privacy_policies, ['https://policies.google.com/privacy', 'https://www.wordfence.com/privacy-policy/']);
});

test('the built manifest has the package version after the name and the tools at the end', () => {
  const tools = [{ name: 'a', description: 'A.' }, { name: 'b' }];
  const manifest = buildManifest(template, packageVersion(), tools);
  assert.equal(manifest.version, pkg.version);
  assert.deepEqual(Object.keys(manifest).slice(0, 3), ['manifest_version', 'name', 'version']);
  assert.deepEqual(manifest.tools, tools);
  assert.equal(Object.keys(manifest).at(-1), 'tools');
  assert.throws(() => buildManifest({ ...template, version: '1.0.0' }, pkg.version, tools), /must not set version or tools/);
});

test("the manifest's tools are the server's tools/list", { timeout: 60_000 }, async () => {
  const fromBuild = await serverTools(ENTRY);
  const dir = mkdtempSync(path.join(os.tmpdir(), 'seekwide-mcpb-tools-'));
  cleanup.push(dir);
  const server = startProcess(dir, { SEEKWIDE_DATA_DIR: path.join(dir, 'data') });
  await server.request({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'mcpb-test', version: '1.0.0' } } });
  const list = await server.request({ id: 2, method: 'tools/list', params: {} });
  await server.close();
  assert.deepEqual(fromBuild, list.result.tools.map((/** @type {any} */ tool) => ({ name: tool.name, description: tool.description })));
  assert.ok(fromBuild.length > 10);
});

test("with the form left empty, as Desktop passes it, the server starts and asks for a project folder", { timeout: 60_000 }, async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'seekwide-mcpb-empty-'));
  cleanup.push(dir);
  for (const values of [env, Object.fromEntries(Object.keys(env).map((name) => [name, '']))]) {
    const server = startProcess(dir, { SEEKWIDE_DATA_DIR: path.join(dir, 'data'), ...values });
    await server.request({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'mcpb-test', version: '1.0.0' } } });
    const refused = await server.request({ id: 2, method: 'tools/call', params: { name: 'runs_list', arguments: {} } });
    await server.close();
    assert.equal(refused.result.isError, true);
    assert.match(refused.result.content[0].text, /No project folder is set/);
    assert.equal(existsSync(path.join(dir, '.seekwide')), false);
  }
});

test('the bundle ships the files of the npm package', () => {
  assert.deepEqual(packageEntries(), [...pkg.files, 'package.json']);
});

test('on a Node.js older than 22 the build stops with a message before it installs or downloads anything', { timeout: 20_000 }, () => {
  const pretend = `data:text/javascript,Object.defineProperty(process,'versions',{value:{...process.versions,node:'18.20.0'}})`;
  const out = mkdtempSync(path.join(os.tmpdir(), 'seekwide-mcpb-old-'));
  cleanup.push(out);
  const result = spawnSync(process.execPath, ['--import', pretend, BUILD_SCRIPT, '--out', out], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /needs Node\.js 22 or newer.*this is Node\.js 18\.20\.0/);
  assert.deepEqual(readdirSync(out), []);
});
