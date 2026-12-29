// How much work one audit is: the instructions the processor retires while
// speed-worker.js crawls the 200 pages of site.js, runs every check and renders
// both reports. Instructions rather than seconds, because they hardly change
// when other programs keep the machine busy. The number is the median of
// several runs.
//
// `findings_hash` stands for everything the audit found. Code that only became
// faster or simpler leaves it as it was.
//
// Usage: node bench/speed.js [--json]

import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { run } from './process.js';

/** @import { Run } from '../plugin/server/src/types.js' */

const RUNS = 3;
// V8 plans its full garbage collections by the clock, so on a busy machine the
// same audit came out up to 2.5% higher: with 3 to 6 of them in a run, and, once
// a run takes longer than 100 seconds, one more from the memory reducer. A large
// old space without that reducer leaves a single one, near the start. One thread
// takes out the waiting of the threads that help with collecting and compiling.
const NODE_FLAGS = ['--single-threaded', '--initial-old-space-size=2048', '--no-memory-reducer'];
const PHASES = /** @type {const} */ (['crawl', 'checks', 'report']);

/** @param {number[]} values  An odd number of them. */
const median = (values) => [...values].sort((a, b) => a - b)[(values.length - 1) / 2];

/**
 * A hash of all findings and of each check's counts, without what changes from
 * run to run: the time, and the server's port with the ids and the order that
 * follow from it.
 * @param {Run} audit @param {string} origin
 */
function hashFindings({ findings, checks }, origin) {
  const lines = [...findings.map(({ id, detected_at, ...finding }) => finding), ...checks].map((entry) => JSON.stringify(entry).replaceAll(new URL(origin).host, '{host}')).sort();
  return createHash('sha256').update(lines.join('\n')).digest('hex').slice(0, 16);
}

/** One audit in a process of its own. */
async function audit() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'seekwide-speed-'));
  try {
    const { code, stdout, stderr } = await run('/usr/bin/time', ['-l', process.execPath, ...NODE_FLAGS, path.join(import.meta.dirname, 'speed-worker.js'), dir]);
    const instructions = Number(/^\s*(\d+)\s+instructions retired$/m.exec(stderr)?.[1]);
    if (code !== 0 || !(instructions > 0)) throw new Error(`The audit of the site failed:\n${stderr}`);
    const { cpu_seconds: cpuSeconds, origin, findings_file: file } = JSON.parse(stdout);
    const stored = JSON.parse(await readFile(file, 'utf8'));
    return { instructions, cpuSeconds, findings: stored.findings.length, hash: hashFindings(stored, origin) };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

if (process.platform !== 'darwin' || process.arch !== 'arm64') {
  throw new Error(`The speed benchmark runs on macOS on Apple Silicon only: it reads the instruction count that /usr/bin/time -l prints there. This is ${process.platform} on ${process.arch}.`);
}
// One after the other. The count includes what the kernel does for the process,
// and when memory is short that is more: it takes pages away and gives them back,
// at some 30,000 instructions a page. Three audits at once need 1.9 GB, and one
// busy stretch would hit all of them.
/** @type {Awaited<ReturnType<typeof audit>>[]} */
const audits = [];
for (let i = 0; i < RUNS; i++) audits.push(await audit());
if (new Set(audits.map((one) => one.hash)).size > 1) throw new Error(`The same code found different things in the same site: ${audits.map((one) => `${one.findings} findings, hash ${one.hash}`).join('; ')}`);

const runs = audits.map((one) => one.instructions);
const result = {
  instructions: median(runs),
  runs,
  cpu_seconds: Object.fromEntries(PHASES.map((phase) => [phase, Math.round(100 * median(audits.map((one) => one.cpuSeconds[phase]))) / 100])),
  findings: audits[0].findings,
  findings_hash: audits[0].hash,
};

if (process.argv.includes('--json')) {
  process.stdout.write(`${JSON.stringify(result)}\n`);
} else {
  const billions = (/** @type {number} */ value) => (value / 1e9).toFixed(2);
  process.stdout.write(`${billions(result.instructions)} billion instructions, the median of ${runs.map(billions).join(', ')}\n`);
  process.stdout.write(`CPU seconds: ${PHASES.map((phase) => `${phase} ${result.cpu_seconds[phase]}`).join(', ')} (the crawl includes reading the pages; these depend on how busy the machine is)\n`);
  process.stdout.write(`${result.findings} findings, hash ${result.findings_hash}\n`);
}
