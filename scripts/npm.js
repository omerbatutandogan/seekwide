// npm, run by the Node.js that runs this script or the tests: for the build of
// the Claude Desktop bundle (build-mcpb.js) and the tests of the npm package.
// npm is started as `node npm-cli.js` rather than through `npm` or `npm.cmd`:
// on Windows `npm` is a batch file, which Node.js starts only through a shell.

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

/** The npm that started this process (`npm test`, `npm run`), or the one that came with this Node.js. */
function npmCli() {
  const candidates = [
    process.env.npm_execpath,
    path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.join(path.dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ];
  const found = candidates.find((file) => file !== undefined && file.endsWith('npm-cli.js') && existsSync(file));
  if (found === undefined) throw new Error(`npm-cli.js was not found next to ${process.execPath}; run this through "npm run" or "npm test".`);
  return found;
}

/**
 * Run npm in a folder and return what it printed on stdout. Throws with npm's
 * output when it fails.
 * @param {string[]} args
 * @param {string} cwd
 * @param {{quiet?: boolean}} [options]  `quiet: false` lets npm's progress and warnings through to stderr.
 * @returns {string}
 */
export function npm(args, cwd, { quiet = true } = {}) {
  const result = spawnSync(process.execPath, [npmCli(), ...args], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    // No update notice, no funding or audit requests, and nothing from the user's own npm settings.
    env: { ...process.env, npm_config_update_notifier: 'false', npm_config_fund: 'false', npm_config_audit: 'false' },
    stdio: ['ignore', 'pipe', quiet ? 'pipe' : 'inherit'],
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`npm ${args.join(' ')} failed (${result.status}):\n${result.stdout}\n${result.stderr}`);
  return result.stdout;
}
