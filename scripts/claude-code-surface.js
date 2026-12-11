#!/usr/bin/env node
// What Claude Code sees of Seekwide, captured so a test can compare it byte for
// byte: the server's answers to the handshake Claude Code sends, its tool list,
// a few tool results, and a SHA-256 of every skill and reference file.
//
// The recorded evals embed all of this, and re-recording them costs money, so
// work for other clients must leave it as it is. Run with --write only when a
// change to what Claude Code sees is intended:
//
//   node scripts/claude-code-surface.js --write

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN = path.join(ROOT, 'plugin');
export const SNAPSHOT_FILE = path.join(ROOT, 'test', 'claude-code-surface.json');

/** Tool calls whose text is compared. They need no network and touch only an empty project folder. */
const CALLS = [
  { name: 'check_info', arguments: { check_ids: ['smo.og.image_missing'] } },
  { name: 'profile_get', arguments: {} },
  { name: 'runs_list', arguments: {} },
  { name: 'plan_get', arguments: {} },
  { name: 'findings_query', arguments: { run_id: 'no-such-run' } },
];

/**
 * SHA-256 of every file under a folder, keyed by its path relative to the plugin.
 * @param {string} dir
 * @returns {Record<string, string>}
 */
function hashTree(dir) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const entry of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);
    out[path.relative(PLUGIN, file).split(path.sep).join('/')] = createHash('sha256').update(readFileSync(file)).digest('hex');
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}

/**
 * Start the server as Claude Code does (plugin/.mcp.json, with the variables
 * Claude Code sets), send the legacy handshake, list the tools and make the calls.
 * @returns {Promise<object>}
 */
export async function captureSurface() {
  const project = mkdtempSync(path.join(os.tmpdir(), 'seekwide-surface-project-'));
  const data = mkdtempSync(path.join(os.tmpdir(), 'seekwide-surface-data-'));
  try {
    const mcp = JSON.parse(readFileSync(path.join(PLUGIN, '.mcp.json'), 'utf8')).mcpServers.seekwide;
    /** @param {string} value */
    const substitute = (value) =>
      value
        .replaceAll('${CLAUDE_PLUGIN_ROOT}', PLUGIN)
        .replaceAll('${CLAUDE_PLUGIN_DATA}', data)
        .replace(/\$\{user_config\.[a-z_]+\}/g, '');
    /** @type {NodeJS.ProcessEnv} */
    const env = {
      // This process's environment without anything Claude Code or Seekwide set, so the capture is the same inside and outside Claude Code.
      ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(CLAUDE|SEEKWIDE)/.test(name))),
      CLAUDECODE: '1',
      CLAUDE_PLUGIN_ROOT: PLUGIN,
      CLAUDE_PLUGIN_DATA: data,
      CLAUDE_PROJECT_DIR: project,
    };
    for (const [key, value] of Object.entries(mcp.env)) env[key] = substitute(value);
    const child = spawn(mcp.command, mcp.args.map(substitute), { cwd: project, env, stdio: ['pipe', 'pipe', 'ignore'] });

    /** @type {Map<number, (message: any) => void>} */
    const pending = new Map();
    let buffer = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      buffer += chunk;
      for (let at = buffer.indexOf('\n'); at !== -1; at = buffer.indexOf('\n')) {
        const line = buffer.slice(0, at);
        buffer = buffer.slice(at + 1);
        const message = JSON.parse(line);
        pending.get(message.id)?.(message);
        pending.delete(message.id);
      }
    });
    let nextId = 1;
    /** @param {string} method @param {object} [params] @returns {Promise<any>} */
    const request = (method, params) =>
      new Promise((resolve) => {
        const id = nextId++;
        pending.set(id, resolve);
        child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
      });

    const initialize = await request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: { roots: {} },
      clientInfo: { name: 'claude-code', version: '2.1.0' },
    });
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
    const tools = await request('tools/list', {});
    const calls = [];
    for (const call of CALLS) calls.push({ call, response: await request('tools/call', call) });
    child.stdin.end();
    await new Promise((resolve) => child.on('close', resolve));

    // Only what changes from machine to machine or release to release is replaced.
    const version = JSON.parse(readFileSync(path.join(PLUGIN, 'package.json'), 'utf8')).version;
    let text = JSON.stringify({ initialize, tools, calls }).replaceAll(`"version":"${version}"`, '"version":"<VERSION>"');
    // The folder appears in tool text that is itself JSON, so it can be escaped
    // more than once; on Windows its separators are backslashes.
    const escaped = [project];
    for (let level = 0; level < 3; level++) escaped.unshift(JSON.stringify(escaped[0]).slice(1, -1));
    for (const form of escaped) text = text.replaceAll(form, '<PROJECT_DIR>');
    text = text.replace(/<PROJECT_DIR>(?:\\)+(?=[^"\\])/g, '<PROJECT_DIR>/');
    return { ...JSON.parse(text), files: { ...hashTree(path.join(PLUGIN, 'skills')), ...hashTree(path.join(PLUGIN, 'references')) } };
  } finally {
    rmSync(project, { recursive: true, force: true });
    rmSync(data, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const surface = await captureSurface();
  if (process.argv.includes('--write')) {
    writeFileSync(SNAPSHOT_FILE, `${JSON.stringify(surface, null, 2)}\n`);
    console.log(`Wrote ${path.relative(ROOT, SNAPSHOT_FILE)}.`);
  } else {
    console.log(JSON.stringify(surface, null, 2));
  }
}
