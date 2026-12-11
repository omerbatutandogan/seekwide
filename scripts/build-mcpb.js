#!/usr/bin/env node
// Builds the Claude Desktop extension, dist/seekwide-<version>.mcpb, from
// plugin/: the same files the npm package ships (plugin/package.json's
// `files`), parse5 installed from plugin/package-lock.json, and a manifest
// written from desktop/manifest.json with the version and the server's own
// tool list. The bundle is validated and packed with the @anthropic-ai/mcpb
// that desktop/package-lock.json locks, and is not signed.
//
// Usage: npm ci --ignore-scripts --prefix desktop (once), then
//        node scripts/build-mcpb.js [--out <folder>]   (npm run build:mcpb)
//
// It needs the npm registry, or npm's cache, for parse5; nothing else goes
// over the network. The staging folder is made under the
// system's temporary folder and removed afterwards.

import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { ICON_FILE, PLUGIN, ROOT, buildManifest, mcpb as runMcpb, readTemplate, serverTools } from './mcpb-manifest.js';
import { npm } from './npm.js';

const REQUIRED_MAJOR = 22;

/**
 * The files and folders of the npm package, as paths from plugin/: `files`
 * from plugin/package.json and package.json, which npm always adds. Dotfiles
 * inside them are not copied, as npm leaves them out.
 * @returns {string[]}
 */
export function packageEntries() {
  const pkg = JSON.parse(readFileSync(path.join(PLUGIN, 'package.json'), 'utf8'));
  return [...pkg.files, 'package.json'];
}

/**
 * Build the bundle into `outDir` and return its path.
 * @param {string} outDir
 * @returns {Promise<string>}
 */
export async function buildMcpb(outDir) {
  const major = Number(process.versions.node.split('.')[0]);
  if (major < REQUIRED_MAJOR) {
    throw new Error(`Building the bundle needs Node.js ${REQUIRED_MAJOR} or newer, the version the server runs on; this is Node.js ${process.versions.node}.`);
  }
  const staging = mkdtempSync(path.join(os.tmpdir(), 'seekwide-mcpb-'));
  try {
    for (const entry of [...packageEntries(), 'package-lock.json']) {
      cpSync(path.join(PLUGIN, entry), path.join(staging, entry), {
        recursive: true,
        filter: (source) => !path.basename(source).startsWith('.'),
      });
    }
    process.stderr.write('Installing the runtime dependencies from plugin/package-lock.json\n');
    npm(['ci', '--omit=dev', '--ignore-scripts', '--prefer-offline', '--no-audit', '--no-fund'], staging, { quiet: false });
    // npm's record of the install; mcpb leaves out package-lock.json, but not this one.
    rmSync(path.join(staging, 'node_modules', '.package-lock.json'), { force: true });
    copyFileSync(ICON_FILE, path.join(staging, 'icon.png'));

    const version = JSON.parse(readFileSync(path.join(staging, 'package.json'), 'utf8')).version;
    const tools = await serverTools(path.join(staging, 'server', 'src', 'index.js'));
    const manifest = buildManifest(readTemplate(), version, tools);
    writeFileSync(path.join(staging, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

    const mcpb = (/** @type {string[]} */ ...args) => runMcpb(args, staging, { quiet: false });
    process.stdout.write(mcpb('validate', path.join(staging, 'manifest.json')));
    mkdirSync(outDir, { recursive: true });
    const output = path.join(path.resolve(outDir), `seekwide-${version}.mcpb`);
    rmSync(output, { force: true });
    mcpb('pack', staging, output);
    return output;
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const at = process.argv.indexOf('--out');
  const outDir = at === -1 ? path.join(ROOT, 'dist') : process.argv[at + 1];
  if (outDir === undefined) {
    process.stderr.write('Usage: node scripts/build-mcpb.js [--out <folder>]\n');
    process.exit(2);
  }
  buildMcpb(outDir).then(
    (output) => {
      const { size } = statSync(output);
      process.stdout.write(`Built ${output} (${(size / 1024).toFixed(0)} KiB, ${size} bytes). It is not signed.\n`);
    },
    (error) => {
      process.stderr.write(`build-mcpb: ${error instanceof Error ? error.message : String(error)}\n`);
      process.exitCode = 1;
    },
  );
}
