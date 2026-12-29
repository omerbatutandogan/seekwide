// One benchmark at a time on this machine, whichever worktree it runs in: two
// at once would compete for the processor and make each other's tests time out.
//
// The lock is a folder that holds one empty file named after the process that
// has it. A process prepares such a folder of its own and renames it to the
// lock, which the system allows only while the lock is missing or empty. So
// there is no moment at which two have it, and a lock whose process is gone can
// be emptied by anyone who waits.

import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, renameSync, rmSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const LOCK = path.join(os.tmpdir(), 'seekwide-bench.lock');
const OWN = `${LOCK}.${process.pid}`;
const WAIT_MS = 15 * 60_000;
const LOOK_EVERY_MS = 500;

/** The process whose name is in the lock, or null when it is free. */
function holder() {
  try {
    return readdirSync(LOCK)[0] ?? null;
  } catch {
    return null;
  }
}

/** Whether a benchmark still runs under this process id; another program may have been given it since. @param {string} pid */
function isBenchmark(pid) {
  try {
    return execFileSync('ps', ['-p', pid, '-o', 'command='], { encoding: 'utf8' }).includes('bench/run.js');
  } catch {
    return false;
  }
}

/** Do something to a file or folder that another process may have dealt with already. @param {() => void} action */
function attempt(action) {
  try {
    action();
    return true;
  } catch (error) {
    if (['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(/** @type {NodeJS.ErrnoException} */ (error).code ?? '')) return false;
    throw error;
  }
}

/**
 * Wait until no other benchmark runs and take the lock. Rejects after 15 minutes.
 * @param {(message: string) => void} say  Told once whom this process waits for.
 */
export async function takeLock(say) {
  mkdirSync(OWN, { recursive: true });
  writeFileSync(path.join(OWN, String(process.pid)), '');
  let told = null;
  for (const start = performance.now(); !attempt(() => renameSync(OWN, LOCK));) {
    const pid = holder();
    if (pid !== null && (pid === String(process.pid) || !isBenchmark(pid))) {
      say(`taking over the lock of process ${pid}, which is gone`);
      attempt(() => unlinkSync(path.join(LOCK, pid)));
      continue;
    }
    if (performance.now() - start > WAIT_MS) throw new Error(`Other benchmarks have held ${LOCK} for 15 minutes, now process ${pid}.`);
    if (pid !== null && pid !== told) say(`waiting for the benchmark of process ${told = pid} to end`);
    await sleep(LOOK_EVERY_MS);
  }
}

/** Give the lock back, or stop waiting for it. Does nothing when this process has neither, so it can always be called at the end. */
export function releaseLock() {
  rmSync(OWN, { recursive: true, force: true });
  if (attempt(() => unlinkSync(path.join(LOCK, String(process.pid))))) attempt(() => rmdirSync(LOCK));
}
