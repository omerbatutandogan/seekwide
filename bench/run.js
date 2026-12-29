// The benchmark of the improvement loop: runs the four parts and the gates and
// prints one JSON object as the last line of stdout; progress goes to stderr.
// What the numbers mean is in README.md. The files written with the options
// below hold the same `raw` values and the list of the expectations that are
// right, which the printed line leaves out for its length.
//
// Usage: node bench/run.js [--reference <file>] [--write-reference <file>] [--write-baseline]
//
//   --reference <file>        compare with these values instead of the baseline's
//   --write-reference <file>  store this run's values there, if every gate passes
//   --write-baseline          store them in baseline.json, as what 50 points are from now on
//
// Exit code 0: every gate passes. 1: one does not; the JSON has primary 0 and
// says why in `violations`. 2: nothing was measured, and there is no JSON.

import { readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { releaseLock, takeLock } from './lock.js';
import { run, stopAll } from './process.js';

const BASELINE = path.join(import.meta.dirname, 'baseline.json');
/** For each part. Far above the 2 minutes that the longest takes on a busy machine, since the machine can be busier still. */
const TIME_LIMIT_MS = 15 * 60_000;

/** @typedef {'accuracy'|'speed'|'coverage'|'simplicity'} Part */
/** The values the parts print with --json, by part; null for a part that gave none. @typedef {Record<Part, any>} Raw */
/** @typedef {{raw: any, failed: string[], problems: string[]}} Measured  `failed` are the tests that failed. */

/**
 * How each part counts. Speed has no weight and is only guarded: a crawl of 200
 * pages pauses for 207 seconds between its requests and the whole audit computes
 * for about 8, so faster code hardly shortens an audit.
 *
 * The value of the baseline is worth 50 points and the target 100, on a straight
 * line in both directions. `tolerance` is how many points a part may fall below
 * the reference before that counts as a loss. For speed and coverage it is a
 * little more than what varies between runs of the same code:
 *
 * - speed: one point is 1% of the instructions of the baseline. The medians of 6
 *   whole runs, at load averages of 11 to 50, lay within 0.27% of each other. Of
 *   their 18 audits 17 lay within 0.86%, and one was 4% lower: hence a median.
 *   When other programs make memory short, the count goes up: a run that shared
 *   the machine with two more audits, at load averages of 29 to 140, came out
 *   1.4% higher, and audits that ran three at a time, at 40 to 290, up to 2%.
 *   So 3 points, and a loss close to that deserves a second run on its own.
 * - coverage: V8 merges the blocks that were taken equally often, so the number
 *   of branches varies a little. 15 runs, at load averages of 11 to 150, found
 *   18,623 to 18,629 of them with 17,246 or 17,247 taken: a spread of 0.34 points.
 *
 * Accuracy and simplicity came out the same in every run, down to the list of
 * the expectations that are right. Simplicity may lose a quarter of a point all
 * the same, which is 7 branches in functions that are over the limit already: a
 * fix often needs a condition there, and the score still counts it.
 * @type {Record<Part, {weight: number, value: (raw: any) => number, target: (start: number) => number, tolerance: number}>}
 */
const PARTS = {
  accuracy: { weight: 0.6, value: (raw) => raw.wrong, target: () => 0, tolerance: 0 },
  speed: { weight: 0, value: (raw) => raw.instructions, target: (start) => start / 2, tolerance: 3 },
  coverage: { weight: 0.2, value: (raw) => raw.percent, target: () => 97, tolerance: 0.5 },
  simplicity: { weight: 0.2, value: (raw) => raw.excess, target: (start) => start * 0.6, tolerance: 0.25 },
};
const NAMES = /** @type {Part[]} */ (Object.keys(PARTS));

/** Commands that must succeed. */
const GATES = {
  'type check': ['node_modules/.bin/tsc', '-p', 'jsconfig.json'],
  'docs/checks.md': ['scripts/gen-checks-doc.js', '--check'],
  'directory rules': ['scripts/check-directory-rules.js'],
};

const round = (/** @type {number} */ value) => Math.round(value * 100) / 100;
const start = performance.now();
/** A list for the last line of stdout, which is read in full: the first 20 entries, cut to 300 characters. All of it is on stderr. @param {string[]} list */
const brief = (list) => [...list.slice(0, 20).map((entry) => (entry.length > 300 ? `${entry.slice(0, 300)}...` : entry)), ...(list.length > 20 ? [`and ${list.length - 20} more, on stderr`] : [])];
/** @param {string} message */
const say = (message) => process.stderr.write(`[${((performance.now() - start) / 1000).toFixed(1).padStart(5)} s] ${message}\n`);

/** The value of a part that its points depend on, or null when there is none. @param {Part} part @param {Raw} raw */
const valueOf = (part, raw) => (raw[part] === null ? null : PARTS[part].value(raw[part]) ?? null);

/** The points of a part, before rounding; none without a value. @param {Part} part @param {Raw} raw @param {Raw} baseline */
function points(part, raw, baseline) {
  const [now, first] = [valueOf(part, raw), valueOf(part, baseline)];
  if (now === null || first === null) return 0;
  const goal = PARTS[part].target(first);
  // A baseline without a single error is at its target already: every error costs 10 points.
  const score = first === goal ? 100 - 10 * Math.abs(now - goal) : 50 + (50 * (now - first)) / (goal - first);
  return Math.min(100, Math.max(0, score));
}

/** Run a part and read the JSON on its last line. @param {Part} part @returns {Promise<Measured>} */
async function measure(part) {
  const { stdout, stderr, timedOut } = await run(process.execPath, [`bench/${part}.js`, '--json'], { timeoutMs: TIME_LIMIT_MS });
  if (timedOut) return { raw: null, failed: [], problems: [`${part}: no result after ${TIME_LIMIT_MS / 60_000} minutes`] };
  try {
    const { failed = [], problems = [], ...raw } = JSON.parse(stdout.trimEnd().split('\n').at(-1) ?? '');
    say(`${part}: ${JSON.stringify({ ...raw, right: undefined })}`);
    return { raw, failed, problems };
  } catch {
    return { raw: null, failed: [], problems: [`${part}: no result: ${stderr.trim().slice(-1500)}`] };
  }
}

/** @param {string} name @param {string[]} args @returns {Promise<string[]>}  What is wrong, if anything. */
async function gate(name, args) {
  const { code, stdout, stderr, timedOut } = await run(process.execPath, args, { timeoutMs: TIME_LIMIT_MS });
  say(`${name}: ${code === 0 ? 'passes' : 'FAILS'}`);
  return code === 0 ? [] : [`${name}: ${timedOut ? 'did not finish' : `${stdout}${stderr}`.trim().slice(0, 1500)}`];
}

/**
 * What is worse than in the reference: fewer tests, an expectation that was right, a part's points.
 * @param {Raw} raw @param {Raw} reference @param {Raw} baseline
 */
function losses(raw, reference, baseline) {
  const right = new Set(raw.accuracy?.right);
  return [
    ...(raw.coverage?.tests < reference.coverage.tests ? [`tests: ${raw.coverage.tests}, and the reference has ${reference.coverage.tests}`] : []),
    ...(raw.accuracy === null ? [] : reference.accuracy.right.filter((/** @type {string} */ key) => !right.has(key)).map((/** @type {string} */ key) => `accuracy: was right in the reference and is not now: ${key}`)),
    ...NAMES.filter((part) => valueOf(part, raw) !== null).flatMap((part) => {
      const [now, before] = [points(part, raw, baseline), points(part, reference, baseline)];
      return before - now > PARTS[part].tolerance + 1e-9 ? [`${part}: ${now.toFixed(2)} points, and the reference has ${before.toFixed(2)}`] : [];
    }),
  ];
}

/** Dot folders under plugin/ that git ignores, such as the .omc a hook leaves; the npm package test fails on them. */
async function strayFolders() {
  const { stdout } = await run('git', ['ls-files', '--others', '--ignored', '--exclude-standard', '--directory', '--', 'plugin']);
  return stdout.split('\n').filter((entry) => /(^|\/)\.[^/]+\/$/.test(entry));
}

/** @param {string} file @returns {Promise<Raw>} */
async function readRaw(file) {
  const raw = JSON.parse(await readFile(file, 'utf8'));
  const missing = NAMES.filter((part) => typeof valueOf(part, { ...raw, [part]: raw[part] ?? null }) !== 'number');
  if (missing.length > 0) throw new Error(`${file} has no value for ${missing.join(' and ')}.`);
  return raw;
}

async function main() {
  const { values: options } = parseArgs({ options: { reference: { type: 'string' }, 'write-reference': { type: 'string' }, 'write-baseline': { type: 'boolean', default: false } } });
  const stray = await strayFolders();
  if (stray.length > 0) throw new Error(`Remove ${stray.join(' and ')} first: a stray folder in plugin/ breaks the test of the npm package.`);
  if (options['write-baseline'] && options.reference !== undefined) throw new Error('--write-baseline starts anew, so it has nothing to compare with a --reference.');
  const stored = options['write-baseline'] ? null : await readRaw(BASELINE);
  const reference = options.reference === undefined ? stored : await readRaw(options.reference);
  await takeLock(say);

  const loadAverage = round(os.loadavg()[0]);
  say(`load average ${loadAverage}`);
  const [measured, gates] = await Promise.all([Promise.all(NAMES.map(measure)), Promise.all(Object.entries(GATES).map(([name, args]) => gate(name, args)))]);
  const parts = /** @type {Record<Part, Measured>} */ (Object.fromEntries(NAMES.map((part, i) => [part, measured[i]])));
  // On a busy machine a test can run into a time limit of its own. So a failure
  // counts only when it comes back with nothing else of the benchmark running.
  const { coverage: first } = parts;
  const retried = first.raw === null ? first.problems : first.failed;
  if (retried.length > 0) {
    for (const name of retried) say(`failed: ${name}`);
    say('running the tests once more, alone');
    parts.coverage = await measure('coverage');
  }

  const raw = /** @type {Raw & {retried_tests: string[], load_average: number}} */ ({ ...Object.fromEntries(NAMES.map((part) => [part, parts[part].raw])), retried_tests: retried, load_average: loadAverage });
  const violations = [...NAMES.flatMap((part) => [...parts[part].failed.map((name) => `test failed: ${name}`), ...parts[part].problems]), ...gates.flat()];
  // A run that writes the baseline is its own.
  const baseline = stored ?? raw;
  if (reference !== null) violations.push(...losses(raw, reference, baseline));

  const scores = /** @type {Record<Part, number>} */ (Object.fromEntries(NAMES.map((part) => [part, round(points(part, raw, baseline))])));
  const ok = violations.length === 0;
  const primary = ok ? round(NAMES.reduce((total, part) => total + PARTS[part].weight * scores[part], 0)) : 0;
  for (const violation of violations) say(`GATE ${violation}`);
  for (const file of [options['write-baseline'] ? BASELINE : undefined, options['write-reference']]) {
    if (file === undefined) continue;
    if (ok) await writeFile(file, `${JSON.stringify(raw, null, 1)}\n`);
    say(ok ? `wrote ${file}` : `did not write ${file}, because a gate failed`);
  }
  const shown = { ...raw, accuracy: raw.accuracy && { ...raw.accuracy, right: undefined }, retried_tests: brief(retried) };
  process.stdout.write(`${JSON.stringify({ primary, sub_scores: scores, ok, violations: brief(violations), raw: shown })}\n`);
  if (!ok) process.exitCode = 1;
}

process.on('exit', releaseLock);
for (const [signal, number] of /** @type {const} */ ([['SIGHUP', 1], ['SIGINT', 2], ['SIGTERM', 15]])) {
  process.on(signal, () => {
    stopAll();
    process.exit(128 + number);
  });
}
try {
  await main();
} catch (error) {
  stopAll();
  process.stderr.write(`Nothing was measured. ${/** @type {Error} */ (error).message}\n`);
  process.exitCode = 2;
}
