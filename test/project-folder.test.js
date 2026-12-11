import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, afterEach, test } from 'node:test';

import { defaultProjectDir } from '../plugin/server/src/config.js';
import { ToolError } from '../plugin/server/src/mcp/stdio.js';
import { resolveProjectDir } from '../plugin/server/src/tools/common.js';
import { ENTRY, startProcess, stopAll } from './helpers/server-process.js';

const CWD = () => '/working/folder';

/** This process's environment without the variables Claude Code or Seekwide set (the tests may run inside Claude Code). */
function cleanEnv() {
  return Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(CLAUDE|SEEKWIDE)/.test(name)));
}

test("Claude Code's project folder comes first", () => {
  assert.equal(defaultProjectDir({ CLAUDE_PROJECT_DIR: '/claude/project', SEEKWIDE_PROJECT_DIR: '/seekwide/project', CLAUDECODE: '1' }, CWD), '/claude/project');
});

test('SEEKWIDE_PROJECT_DIR is used when Claude Code names no folder', () => {
  assert.equal(defaultProjectDir({ SEEKWIDE_PROJECT_DIR: '/seekwide/project' }, CWD), '/seekwide/project');
  assert.equal(defaultProjectDir({ CLAUDE_PROJECT_DIR: '${CLAUDE_PROJECT_DIR}', SEEKWIDE_PROJECT_DIR: '/seekwide/project' }, CWD), '/seekwide/project');
});

test('the working folder is the default only under Claude Code', () => {
  assert.equal(defaultProjectDir({ CLAUDECODE: '1' }, CWD), '/working/folder');
  assert.equal(defaultProjectDir({ CLAUDE_PLUGIN_ROOT: '/plugins/seekwide' }, CWD), '/working/folder');
  assert.equal(defaultProjectDir({ CLAUDE_PLUGIN_ROOT: '${CLAUDE_PLUGIN_ROOT}' }, CWD), null);
  // plugin/.mcp.json names the client, so the default holds even if Claude Code passed neither variable.
  assert.equal(defaultProjectDir({ SEEKWIDE_CLIENT: 'claude-code' }, CWD), '/working/folder');
  assert.equal(defaultProjectDir({ SEEKWIDE_CLIENT: 'other' }, CWD), null);
  assert.equal(defaultProjectDir({}, CWD), null);
});

test('an empty or unfilled SEEKWIDE_PROJECT_DIR counts as not set', () => {
  // Claude Desktop passes an optional setting the user left empty as the literal placeholder.
  assert.equal(defaultProjectDir({ SEEKWIDE_PROJECT_DIR: '${user_config.project_dir}' }, CWD), null);
  assert.equal(defaultProjectDir({ SEEKWIDE_PROJECT_DIR: '' }, CWD), null);
});

test('with no folder known, a call that names none is refused with what to do', () => {
  assert.throws(
    () => resolveProjectDir(undefined, () => null),
    (error) => error instanceof ToolError && /Pass project_dir/.test(error.message) && /SEEKWIDE_PROJECT_DIR/.test(error.message),
  );
  const named = path.resolve('/sites/example');
  assert.equal(resolveProjectDir(named, () => null), named);
});

test('a relative project_dir argument is still refused as before', () => {
  assert.throws(() => resolveProjectDir('sites/example', () => null), /^ToolError: project_dir must be an absolute path/);
  // Leaving project_dir out is offered only where there is a default to fall back on.
  assert.throws(() => resolveProjectDir('sites/example', () => null), (error) => !/leave project_dir out/.test(String(error)));
  assert.throws(() => resolveProjectDir('sites/example', () => '/projects/site'), /leave project_dir out to use the current project/);
});

const META = {
  'io.modelcontextprotocol/protocolVersion': '2026-07-28',
  'io.modelcontextprotocol/clientCapabilities': {},
  'io.modelcontextprotocol/clientInfo': { name: 'other-client', version: '1.0.0' },
};

afterEach(stopAll);

/**
 * Call one tool on a server started outside Claude Code, in an empty folder of
 * its own (its working folder and home), with this environment added.
 * @param {Record<string, string>} env
 * @param {string} name
 * @param {object} args
 * @returns {Promise<{text: string, isError: boolean, workingFolder: string}>}
 */
async function callTool(env, name, args) {
  const workingFolder = mkdtempSync(path.join(os.tmpdir(), 'seekwide-folder-cwd-'));
  const data = mkdtempSync(path.join(os.tmpdir(), 'seekwide-folder-data-'));
  cleanup.push(workingFolder, data);
  const server = startProcess(workingFolder, { SEEKWIDE_DATA_DIR: data, ...env });
  const response = await server.request({ id: 1, method: 'tools/call', params: { name, arguments: args, _meta: META } });
  await server.close();
  return { text: response.result.content[0].text, isError: response.result.isError === true, workingFolder };
}

/** @type {string[]} */
const cleanup = [];
after(() => {
  for (const dir of cleanup) rmSync(dir, { recursive: true, force: true });
});

test('outside Claude Code the server refuses to guess a folder and writes nothing', async () => {
  for (const name of ['runs_list', 'plan_get', 'profile_get']) {
    const refused = await callTool({}, name, {});
    assert.equal(refused.isError, true, name);
    assert.match(refused.text, /No project folder is set/, name);
    assert.equal(existsSync(path.join(refused.workingFolder, '.seekwide')), false, name);
  }
});

test('outside Claude Code the server works once a folder is given', async () => {
  const project = mkdtempSync(path.join(os.tmpdir(), 'seekwide-folder-project-'));
  cleanup.push(project);
  const fromEnv = await callTool({ SEEKWIDE_PROJECT_DIR: project }, 'runs_list', {});
  assert.equal(fromEnv.isError, false, fromEnv.text);
  assert.equal(JSON.parse(fromEnv.text).project_dir, path.normalize(project));

  const fromArgument = await callTool({}, 'runs_list', { project_dir: project });
  assert.equal(fromArgument.isError, false, fromArgument.text);
  assert.equal(JSON.parse(fromArgument.text).project_dir, path.normalize(project));
});

test('a relative SEEKWIDE_PROJECT_DIR is refused with a message that names it', async () => {
  const refused = await callTool({ SEEKWIDE_PROJECT_DIR: '~/sites/example' }, 'runs_list', {});
  assert.equal(refused.isError, true);
  assert.match(refused.text, /^SEEKWIDE_PROJECT_DIR must be an absolute path \(got "~\/sites\/example"/);
});

test('on a Node.js older than 22 the server says what to do and exits', { timeout: 20_000 }, async () => {
  // Pretend to be Node.js 18 before the entry file runs.
  const pretend = `data:text/javascript,Object.defineProperty(process,'versions',{value:{...process.versions,node:'18.20.0'}})`;
  const data = mkdtempSync(path.join(os.tmpdir(), 'seekwide-folder-data-'));
  cleanup.push(data);
  const child = spawn(process.execPath, ['--import', pretend, ENTRY], { env: { ...cleanEnv(), SEEKWIDE_DATA_DIR: data }, stdio: ['pipe', 'pipe', 'pipe'] });
  // If the check ever lets the server start, closing stdin makes it exit instead of waiting for ever.
  child.stdin.end();
  let out = '';
  let err = '';
  child.stdout.on('data', (chunk) => (out += chunk));
  child.stderr.on('data', (chunk) => (err += chunk));
  const code = await new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', resolve);
  });
  assert.equal(code, 1);
  assert.equal(out, '');
  assert.match(err, /Seekwide needs Node\.js 22 or newer; this is Node\.js 18\.20\.0/);
});
