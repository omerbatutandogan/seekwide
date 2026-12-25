import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { IMPORT_MAX_BYTES } from '../../plugin/server/src/imports/read-file.js';
import { hasCounts, hasKeys, headProblem, isDate, isFileEntry, isFilledList, isFilledText, isFilterList, isObject, isPeriod, isText, isTime, isTrimmedText, isUrl } from '../../plugin/server/src/imports/record.js';

const FILE = { path: 'exports/report.csv', format: 'csv', bytes: 10, sha256: 'a'.repeat(64) };

describe('the small forms of a stored import', () => {
  it('allow exactly the fields the plugin writes, and whole numbers from 0 as counts', () => {
    assert.deepEqual([{}, [], null, 'a'].map(isObject), [true, false, false, false]);
    assert.equal(hasKeys({ a: 1, b: 2 }, ['b', 'a']), true);
    for (const value of [{ a: 1 }, { a: 1, b: 2, c: 3 }, { a: 1, c: 2 }, [1, 2], null, 'ab']) assert.equal(hasKeys(value, ['a', 'b']), false);
    assert.equal(hasCounts({ a: 0, b: 2 }, ['a', 'b']), true);
    for (const b of [-1, 1.5, '1', null, 2 ** 53]) assert.equal(hasCounts({ a: 0, b }, ['a', 'b']), false);
  });

  it('tell text that may be empty, must be filled and must be trimmed apart', () => {
    /** @type {[string, boolean, boolean, boolean][]} */
    const texts = [['a b', true, true, true], ['می\u200cخواهم', true, true, true], [' a', true, true, false], ['', true, false, false], ['a\nb', false, false, false], ['a\u202e', false, false, false], ['abcdefghij', true, true, true], ['abcdefghijk', false, false, false]];
    for (const [text, any, filled, trimmed] of texts) assert.deepEqual([isText(text, 10), isFilledText(text, 10), isTrimmedText(text, 10)], [any, filled, trimmed], JSON.stringify(text));
    for (const value of [null, 5, ['a']]) assert.deepEqual([isText(value, 10), isFilledText(value, 10), isTrimmedText(value, 10)], [false, false, false]);
  });

  it('take only dates and times that exist, and never null', () => {
    assert.deepEqual(['2026-02-28', '2026-02-30', '1999-12-31', ' 2026-02-28', null, 20260228].map(isDate), [true, false, false, false, false, false]);
    assert.deepEqual(['2026-02-28T10:00:00.000Z', '2026-02-28', '2026-13-01T10:00:00.000Z', null, { toString: 1 }].map(isTime), [true, false, false, false, false]);
    assert.equal(isPeriod(null), true);
    assert.equal(isPeriod({ start: '2026-01-01', end: '2026-01-01' }), true);
    for (const period of [{ start: null, end: null }, { start: '2026-01-02', end: '2026-01-01' }, { start: '2026-02-30', end: '2026-03-01' }, { start: '2026-02-01', end: '2026-02-30' },
      { start: '2026-01-01' }, { start: '2026-01-01', end: '2026-01-02', from: 'user' }, '2026-01-01']) assert.equal(isPeriod(period), false, JSON.stringify(period));
  });

  it('take normalized web addresses, lists that are not empty and short filters', () => {
    assert.deepEqual(['https://a.example/', 'https://A.example', 'javascript:1', `https://a.example/${'x'.repeat(3000)}`, null].map(isUrl), [true, false, false, false, false]);
    assert.deepEqual([[1], [], [1, 2, 3], { length: 1 }, null].map((value) => isFilledList(value, 2)), [true, false, false, false, false]);
    assert.equal(isFilterList([{ name: 'Country', value: '' }], 1), true);
    for (const filters of [null, [{ name: 'a', value: 'b' }, { name: 'c', value: 'd' }], [{ name: 'a' }], [{ name: 'a', value: 1 }], [{ name: 'a\nb', value: 'c' }]]) assert.equal(isFilterList(filters, 1), false);
  });
});

describe('isFileEntry and headProblem', () => {
  it('take the description of a file the import could have read, with the path in the form of its kind', () => {
    assert.equal(isFileEntry(FILE, isText), true);
    assert.equal(isFileEntry({ ...FILE, bytes: IMPORT_MAX_BYTES }, isText), true);
    assert.equal(isFileEntry(FILE, () => false), false);
    for (const wrong of [{ format: 'pdf' }, { bytes: -1 }, { bytes: IMPORT_MAX_BYTES + 1 }, { sha256: 'A'.repeat(64) }, { sha256: ['a'.repeat(64)] }, { sha256: { toString: 1 } }, { path: 'a'.repeat(301) }, { note: 'x' }]) assert.equal(isFileEntry({ ...FILE, ...wrong }, isText), false, JSON.stringify(wrong).slice(0, 40));
  });

  it('name the first field that is wrong, in the order of the record', () => {
    const form = { sources: ['one', 'two'], what: 'a report', keys: ['schema_version', 'source', 'imported_at', 'file'], version: 1 };
    const record = { schema_version: 1, source: 'one', imported_at: '2026-01-01T00:00:00.000Z', file: FILE };
    assert.equal(headProblem(record, 'one', form), null);
    assert.equal(headProblem(record, 'three', form), 'the source is not a report');
    assert.equal(headProblem(record, 'two', form), 'source does not match the file name');
    assert.equal(headProblem([], 'one', form), 'the file has fields the plugin does not write, or lacks some');
    assert.equal(headProblem({ ...record, imported_at: 'today', file: null }, 'one', form), 'imported_at is not a date');
    assert.equal(headProblem({ ...record, schema_version: 2, source: 'two' }, 'one', form), 'schema_version is not one this version reads');
    assert.equal(headProblem({ ...record, file: null }, 'one', form), 'file is not a valid description of the imported file');
    assert.equal(headProblem(record, 'one', { ...form, isPath: () => false }), 'file is not a valid description of the imported file');
  });
});
