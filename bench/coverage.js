// Runs every test once, with coverage, for two answers: do the tests pass, and
// what share of the branches of plugin/server/src do they take. The branches are
// counted from the lcov report, because the printed table rounds.
//
// Usage: node bench/coverage.js [--json]
//
// The exit code is 1 when the test gate fails: a test failed, was cancelled,
// skipped or left as a todo, or code hides from the measurement. When a test
// failed there is no coverage figure: a process that was killed or ran out of
// time leaves none, so the rest would look less covered than it is.

import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { ROOT, run } from './process.js';

const SOURCE = 'plugin/server/src';
const FILES_SHOWN = 15;

/**
 * The branches of each file of an lcov report, and the lines of those no test took.
 * @param {string} lcov
 */
function readLcov(lcov) {
  return lcov.split('end_of_record').filter((record) => record.includes('SF:')).map((record) => {
    const number = (/** @type {string} */ field) => Number(new RegExp(`^${field}:(\\d+)$`, 'm').exec(record)?.[1] ?? 0);
    return {
      file: path.relative(ROOT, path.resolve(ROOT, /** @type {RegExpExecArray} */ (/^SF:(.*)$/m.exec(record))[1])),
      hit: number('BRH'),
      found: number('BRF'),
      lines: [...record.matchAll(/^BRDA:(\d+),\d+,\d+,(?:0|-)$/gm)].map((match) => Number(match[1])),
    };
  });
}

/** What the test runner counted, or null when it did not finish. The last such block, since a test may print the output of a runner of its own. @param {string} tap */
function readCounts(tap) {
  const names = ['tests', 'suites', 'pass', 'fail', 'cancelled', 'skipped', 'todo'];
  const last = [...tap.matchAll(new RegExp(names.map((name) => `^# ${name} (\\d+)$`).join('\\n'), 'gm'))].at(-1);
  return last === undefined ? null : Object.fromEntries(names.map((name, i) => [name, Number(last[i + 1])]));
}

/** The failed tests, each with its place and the start of its error. A suite is "not ok" too when a test in it failed, and is left out. @param {string} tap */
function readFailures(tap) {
  return [...tap.matchAll(/^( *)not ok \d+ - (.*)\n\1  ---\n([\s\S]*?)\n\1  \.\.\.$/gm)]
    .filter(([, , name, details]) => !/ # (?:SKIP|TODO)/.test(name) && !details.includes("failureType: 'subtestsFailed'"))
    .map(([, , name, details]) => {
      const field = (/** @type {string} */ key) => new RegExp(`^ *${key}: (.*)$`, 'm').exec(details)?.[1].replace(/^'|'$/g, '') ?? '~';
      const error = /^( *)error: \|-\n((?:\1  .*\n?)+)/m.exec(details)?.[2] ?? field('error');
      const ended = ['exitCode', 'signal'].filter((key) => field(key) !== '~').map((key) => `, ${key} ${field(key)}`).join('');
      return `${name} (${field('location').replace(`${ROOT}/`, '')}): ${error.replace(/\s+/g, ' ').trim().slice(0, 300)}${ended}`;
    });
}

/**
 * Source files whose uncovered code the report would not show: those that tell
 * the coverage tool to look away, and those with code that no test loads.
 * @param {Set<string>} reported
 */
async function hiddenFiles(reported) {
  const problems = [];
  for (const name of (await readdir(path.join(ROOT, SOURCE), { recursive: true })).filter((entry) => entry.endsWith('.js')).sort()) {
    const file = path.join(SOURCE, name);
    const text = await readFile(path.join(ROOT, file), 'utf8');
    if (/node:coverage/.test(text)) problems.push(`${file} hides code from the coverage measurement (node:coverage comment)`);
    // The files that hold only types have no code to load.
    const code = text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$|^export \{\};$/gm, '').trim();
    if (!reported.has(file) && code !== '') problems.push(`${file} is not loaded by any test, so its branches are not counted`);
  }
  return problems;
}

const dir = await mkdtemp(path.join(os.tmpdir(), 'seekwide-coverage-'));
const lcovFile = path.join(dir, 'lcov.info');
const { code, stdout, stderr } = await run(process.execPath, [
  '--test', '--experimental-test-coverage', `--test-coverage-include=${SOURCE}/**`,
  '--test-reporter=tap', '--test-reporter-destination=stdout', '--test-reporter=lcov', `--test-reporter-destination=${lcovFile}`,
  'test/**/*.test.js',
]);
const counts = readCounts(stdout);
const failed = readFailures(stdout);
if (failed.length === 0 && (code !== 0 || counts === null || counts.fail + counts.cancelled > 0)) {
  failed.push(`the test runner ended with code ${code} and named no failed test: ${(stderr || stdout).trim().slice(-500)}`);
}
const files = failed.length > 0 ? [] : readLcov(await readFile(lcovFile, 'utf8'));
await rm(dir, { recursive: true, force: true });

const sum = (/** @type {'hit'|'found'} */ field) => files.reduce((total, file) => total + file[field], 0);
const result = { tests: counts?.tests ?? 0, branches_hit: sum('hit'), branches_found: sum('found'), percent: failed.length > 0 ? null : (100 * sum('hit')) / sum('found') };
const problems = [
  ...[...stdout.matchAll(/^ *(?:not )?ok \d+ - (.* # (?:SKIP|TODO).*)$/gm)].map((match) => `test skipped or left as a todo: ${match[1]}`),
  ...(failed.length > 0 ? [] : await hiddenFiles(new Set(files.map((file) => file.file)))),
];

if (process.argv.includes('--json')) {
  process.stdout.write(`${JSON.stringify({ ...result, failed, problems })}\n`);
} else if (failed.length > 0) {
  process.stdout.write(`${failed.length} of ${result.tests} tests failed, so there is no coverage figure:\n${failed.map((name) => `  ${name}\n`).join('')}`);
} else {
  const worst = files.filter((file) => file.found > file.hit).sort((a, b) => (b.found - b.hit) - (a.found - a.hit) || (a.file < b.file ? -1 : 1));
  process.stdout.write(`${Number(result.percent).toFixed(2)}% of the branches of ${SOURCE} are covered: ${result.branches_hit} of ${result.branches_found}, by ${result.tests} tests\n\n`);
  process.stdout.write('The files with the most uncovered branches, and the lines where these start:\n');
  for (const { file, hit, found, lines } of worst.slice(0, FILES_SHOWN)) {
    const at = [...new Set(lines)].sort((a, b) => a - b);
    process.stdout.write(`${String(found - hit).padStart(5)} of ${String(found).padEnd(4)} ${file}  ${at.slice(0, 12).join(' ')}${at.length > 12 ? ` and ${at.length - 12} more` : ''}\n`);
  }
}
if (!process.argv.includes('--json')) for (const problem of problems) process.stdout.write(`GATE ${problem}\n`);
if (failed.length + problems.length > 0) process.exitCode = 1;
