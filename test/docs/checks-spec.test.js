// docs/CHECKS-SPEC.md says the code implements its tables exactly. This holds the tables to the registry: every check has one row,
// and the row's severity, weight and doc key are the check's. The confidence and Needs columns are not compared.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { allChecks } from '../../plugin/server/src/checks/registry.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const checks = new Map(allChecks().map((check) => [check.id, check]));

// The spec's lines, with the lines of a fenced code block blanked (their numbers stay), so that an example is not read as a table.
let fenced = false;
const spec = readFileSync(path.join(ROOT, 'docs', 'CHECKS-SPEC.md'), 'utf8').split('\n').map((text) => {
  const fence = text.startsWith('```');
  if (fence) fenced = !fenced;
  return fence || fenced ? '' : text;
});

// module.group.name. Other tables of the spec also start rows with code (the alt text table has `alt=""`), so rows are matched by form.
const ID_FORM = /^[a-z]+\.[a-z0-9_]+\.[a-z0-9_]+$/;
// The three Wordfence checks say "by CVSS, at most critical / 5": the code declares the most severe rating a finding can have.
const SEVERITY_WEIGHT = /^(?:by CVSS, at most )?([a-z]+) \/ (\d+)$/;
// The Article table names its columns in full; every table's header is read under the short names.
/** @type {Record<string, string>} */
const COLUMN_NAMES = { Check: 'Id', 'Severity / weight': 'Sev / W', Confidence: 'Conf', Source: 'Doc' };

/** The cells of a table row, without the outer pipes. A pipe inside a cell is written `\|`. */
const cellsOf = (/** @type {string} */ line) => line.split(/(?<!\\)\|/).slice(1, -1).map((cell) => cell.trim());

/** @type {{ id: string, line: number, table: number, header: string[] | null, cells: string[] }[]} */
const rows = [];
// A table's header is the line before its `|---|` line. A line that is not part of a table ends the table, so the next one needs a header of its own.
let header = /** @type {string[] | null} */ (null);
let table = 0;
spec.forEach((text, index) => {
  if (!text.startsWith('|')) header = null;
  else if (/^\|(?:\s*:?-+:?\s*\|)+$/.test(text)) {
    header = cellsOf(spec[index - 1]).map((name) => COLUMN_NAMES[name] ?? name);
    table += 1;
  }
  const id = /^\| `([^`]+)` \|/.exec(text)?.[1];
  if (id !== undefined && ID_FORM.test(id)) rows.push({ id, line: index + 1, table, header, cells: cellsOf(text) });
});

/** The check a row is about. */
function checkOf(/** @type {(typeof rows)[number]} */ row) {
  const check = checks.get(row.id);
  assert.ok(check, `${row.id}: CHECKS-SPEC.md line ${row.line} has a row for it, the registry has no such check`);
  return check;
}

/** The cell of a row under a column of its table's header. */
function cell(/** @type {(typeof rows)[number]} */ row, /** @type {string} */ column) {
  const columns = row.header;
  assert.ok(columns?.[0] === 'Id', `${row.id}: CHECKS-SPEC.md line ${row.line} is in a table whose header (the line before its |---| line) does not start with Id or Check`);
  const at = columns.indexOf(column);
  assert.ok(at >= 0, `${row.id}: CHECKS-SPEC.md line ${row.line} is in a table without a "${column}" column`);
  assert.equal(row.cells.length, columns.length, `${row.id}: CHECKS-SPEC.md line ${row.line} has ${row.cells.length} cells, its table has ${columns.length} columns`);
  return row.cells[at];
}

/** @type {Map<string, string[]>} key of the reference list, its URLs (one per row that gives the key) */
const references = new Map();
const referenceStart = spec.indexOf('## Reference list');
for (const text of spec.slice(Math.max(referenceStart, 0))) {
  const row = /^\| ([A-Z][A-Z0-9_]*) \| (https?:\/\/\S+)/.exec(text);
  if (row) references.set(row[1], [...(references.get(row[1]) ?? []), row[2]]);
}

test('CHECKS-SPEC.md has one row for every check of the registry, and no row for any other check', () => {
  assert.ok(checks.size > 0 && rows.length > 0, 'the registry and the spec each list checks');
  for (const id of checks.keys()) {
    const lines = rows.filter((row) => row.id === id).map((row) => row.line);
    assert.equal(lines.length, 1, `${id}: ${lines.length} rows in CHECKS-SPEC.md (lines ${lines.join(', ') || 'none'}), expected exactly one for a check of the registry`);
  }
  for (const row of rows) checkOf(row);
});

test('the severity and weight in a CHECKS-SPEC.md row are the check\'s', () => {
  for (const row of rows) {
    const text = cell(row, 'Sev / W');
    const found = SEVERITY_WEIGHT.exec(text);
    assert.ok(found, `${row.id}: CHECKS-SPEC.md line ${row.line} gives "${text}" for Sev / W, not "severity / weight"`);
    const check = checkOf(row);
    assert.equal(`${found[1]} / ${found[2]}`, `${check.severity} / ${check.weight}`,
      `${row.id}: CHECKS-SPEC.md line ${row.line} says ${found[1]} / ${found[2]}, the check is ${check.severity} / ${check.weight}`);
  }
});

test('the key in the Doc column of a CHECKS-SPEC.md row, which "as above" takes from the row before, has the check\'s doc_ref as its URL', () => {
  assert.ok(referenceStart >= 0 && references.size > 0, 'CHECKS-SPEC.md has a reference list with keys');
  for (const [key, urls] of references) assert.deepEqual([...new Set(urls)], [urls[0]], `${key}: the reference list gives it more than one URL`);
  let previous = '';
  let previousTable = 0;
  for (const row of rows) {
    const text = cell(row, 'Doc');
    // "as above" is the row before in the same table.
    if (row.table !== previousTable) previous = '';
    previousTable = row.table;
    assert.ok(text !== 'as above' || previous !== '', `${row.id}: CHECKS-SPEC.md line ${row.line} says "as above" for Doc, and no row of its table comes before it`);
    // A cell can give more than one key ("LLMSTXT, GOOGLE_AI_OPT"); the first is the check's doc_ref and the others are further sources.
    const key = text === 'as above' ? previous : text.split(',')[0].trim();
    previous = key;
    const url = references.get(key)?.[0];
    assert.ok(url, `${row.id}: CHECKS-SPEC.md line ${row.line} gives "${text}" for Doc, and "${key}" is not a key of the reference list`);
    const check = checkOf(row);
    assert.equal(url, check.doc_ref, `${row.id}: CHECKS-SPEC.md line ${row.line} gives ${key}, which is ${url}; the check's doc_ref is ${check.doc_ref}`);
  }
});
