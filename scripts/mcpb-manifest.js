// The Claude Desktop extension's manifest (MCPB), built from the template in
// desktop/manifest.json: the version comes from plugin/package.json and the
// tool list from the server itself (tools/list), so neither can drift from
// the code. Used by build-mcpb.js and by the tests.

import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PLUGIN = path.join(ROOT, 'plugin');
export const TEMPLATE_FILE = path.join(ROOT, 'desktop', 'manifest.json');
/** The icon the bundle carries, the Claude Code plugin's own (scripts/make-icon.js draws it). */
export const ICON_FILE = path.join(PLUGIN, '.claude-plugin', 'icon.png');
/** The @anthropic-ai/mcpb version the bundle is validated and packed with. */
export const MCPB_PACKAGE = '@anthropic-ai/mcpb@2.1.2';
/** Longest wait for the server to answer tools/list. */
const TIMEOUT_MS = 30_000;

/**
 * @typedef {{name: string, description?: string}} ManifestTool
 * @typedef {{[key: string]: unknown, version?: string, tools?: ManifestTool[]}} Manifest
 */

/** @returns {Manifest} */
export function readTemplate() {
  return JSON.parse(readFileSync(TEMPLATE_FILE, 'utf8'));
}

/** @returns {string} */
export function packageVersion() {
  return JSON.parse(readFileSync(path.join(PLUGIN, 'package.json'), 'utf8')).version;
}

/**
 * The manifest for one build: the template, with the version after `name` and the tools at the end.
 * @param {Manifest} template
 * @param {string} version
 * @param {ManifestTool[]} tools
 * @returns {Manifest}
 */
export function buildManifest(template, version, tools) {
  if ('version' in template || 'tools' in template) throw new Error('desktop/manifest.json must not set version or tools; the build fills them in.');
  /** @type {Manifest} */
  const manifest = {};
  for (const [key, value] of Object.entries(template)) {
    manifest[key] = value;
    if (key === 'name') manifest.version = version;
  }
  manifest.tools = tools.map(({ name, description }) => (description === undefined ? { name } : { name, description }));
  return manifest;
}

/**
 * The tools a server offers a client that declares nothing, as the manifest
 * lists them: the server is started, asked for tools/list once, and stopped.
 * The environment has no project folder and no keys, as when a user has not
 * filled in the settings; the tool list does not depend on them.
 * @param {string} entry  The server's entry file.
 * @returns {Promise<ManifestTool[]>}
 */
export function serverTools(entry) {
  return new Promise((resolve, reject) => {
    const windows = process.platform === 'win32' ? ['SystemRoot', 'windir', 'TEMP', 'TMP'] : [];
    /** @type {NodeJS.ProcessEnv} */
    const env = { PATH: process.env.PATH, HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
    for (const name of windows) env[name] = process.env[name];
    const child = spawn(process.execPath, [entry], { env, stdio: ['pipe', 'pipe', 'pipe'] });
    let buffer = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`The server did not list its tools within ${TIMEOUT_MS} ms. Its log: ${stderr}`));
    }, TIMEOUT_MS);
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.stderr.setEncoding('utf8').on('data', (chunk) => (stderr += chunk));
    child.stdout.setEncoding('utf8').on('data', (chunk) => {
      buffer += chunk;
      for (let newline = buffer.indexOf('\n'); newline !== -1; newline = buffer.indexOf('\n')) {
        const message = JSON.parse(buffer.slice(0, newline));
        buffer = buffer.slice(newline + 1);
        if (message.id === 1) {
          child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
          child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} })}\n`);
        } else if (message.id === 2) {
          clearTimeout(timer);
          child.stdin.end();
          if (message.error) reject(new Error(`tools/list failed: ${JSON.stringify(message.error)}`));
          else resolve(message.result.tools.map((/** @type {ManifestTool} */ tool) => ({ name: tool.name, description: tool.description })));
        }
      }
    });
    const init = { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'seekwide-build-mcpb', version: '1.0.0' } };
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: init })}\n`);
  });
}
