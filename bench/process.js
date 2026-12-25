// Child processes for the benchmark: every part measures or tests in a process
// of its own.

import { spawn } from 'node:child_process';
import path from 'node:path';

/** The folder of the repository this benchmark sits in; every command runs there. */
export const ROOT = path.join(import.meta.dirname, '..');

/** Commands that lead a process group of their own and are still running. @type {Set<import('node:child_process').ChildProcess>} */
const groups = new Set();

/**
 * Run a command to its end and return its output. Never rejects for a command that fails: its exit code says so.
 * @param {string} command
 * @param {string[]} args
 * @param {{timeoutMs?: number}} [options]  With `timeoutMs`, the command and everything it started is stopped after that long.
 * @returns {Promise<{code: number|null, stdout: string, stderr: string, timedOut: boolean}>}
 */
export function run(command, args, { timeoutMs } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], detached: timeoutMs !== undefined });
    let [stdout, stderr, timedOut] = ['', '', false];
    child.stdout.setEncoding('utf8').on('data', (text) => { stdout += text; });
    child.stderr.setEncoding('utf8').on('data', (text) => { stderr += text; });
    const timer = timeoutMs === undefined ? undefined : setTimeout(() => { timedOut = true; stopGroup(child); }, timeoutMs);
    if (timeoutMs !== undefined) groups.add(child);
    const done = () => { clearTimeout(timer); groups.delete(child); };
    child.on('error', (error) => { done(); reject(error); });
    child.on('close', (code) => { done(); resolve({ code, stdout, stderr, timedOut }); });
  });
}

/** @param {import('node:child_process').ChildProcess} child */
function stopGroup(child) {
  try {
    if (child.pid !== undefined) process.kill(-child.pid, 'SIGKILL');
  } catch {
    // It has just ended by itself.
  }
}

/** Stop every command that was started with a time limit, and what it started in turn. */
export function stopAll() {
  for (const child of groups) stopGroup(child);
}
