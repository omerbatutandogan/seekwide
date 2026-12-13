// Bing Webmaster Tools' Keyword Research export: read, and stored and checked like any import.

import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { ImportError } from '../../plugin/server/src/imports/errors.js';
import { MAX_KEYWORDS, keywordTables, parseTrend, trendDirection } from '../../plugin/server/src/imports/keywords-data.js';
import { KEYWORD_IMPORT_SCHEMA_VERSION, keywordImportProblem } from '../../plugin/server/src/imports/keywords-record.js';
import { readTables } from '../../plugin/server/src/imports/parse.js';
import { loadKeywordImport, saveKeywordImport } from '../../plugin/server/src/store/imports.js';
import { KEYWORD_ROWS, bingKeywordResearchDownload, csv } from '../helpers/exports.js';

/** @param {Buffer|string} bytes */
const read = async (bytes) => keywordTables((await readTables(Buffer.from(bytes))).tables);

/** @param {import('../../plugin/server/src/imports/keywords-data.js').KeywordTables} tables */
const record = (tables) => ({
  schema_version: KEYWORD_IMPORT_SCHEMA_VERSION,
  source: /** @type {const} */ ('bing_keyword_research'),
  imported_at: '2026-12-13T09:00:00.000Z',
  file: { path: 'KeywordStats_12_13_2026.csv', format: /** @type {const} */ ('csv'), bytes: 100, sha256: 'a'.repeat(64) },
  period: null,
  ...tables,
});

/** @param {RegExp} message */
const refused = (message) => (/** @type {unknown} */ error) => error instanceof ImportError && message.test(error.message);

describe('keywordTables', () => {
  it('reads the download: a byte order mark, quoted cells, trends of 12 and 11 values and a non-ASCII keyword', async () => {
    const data = await read(bingKeywordResearchDownload());
    assert.deepEqual(data.keywords.map((row) => [row.keyword, row.impressions, row.trend.length]), [
      ['garden hose reel', 5120, 12], ['hose reel', 3400, 12], ['wall hose reel', 2950, 12], ['brass hose fitting', 2410, 11], ['manguera jardín', 2275, 12],
    ]);
    assert.deepEqual(data.keywords[0].trend, [40, 42, 45, 50, 52, 58, 61, 70, 74, 80, 88, 96]);
    assert.deepEqual(data.counts, { skipped_rows: 0, merged_rows: 0, beyond_limit: 0 });
    assert.equal(keywordImportProblem(record(data), 'bing_keyword_research'), null);
  });

  it('reads CRLF line ends, columns in another order, and sorts by impressions then keyword', async () => {
    const crlf = await read(bingKeywordResearchDownload().replace(/\n/g, '\r\n'));
    assert.equal(crlf.keywords.length, KEYWORD_ROWS.length);
    const moved = await read(csv(['Impressions', 'KEYWORD', 'trends'], [['10', 'b', '[1]'], ['10', 'a', '[]'], ['20', 'c', '[ 1, 2 ]']]));
    assert.deepEqual(moved.keywords, [{ keyword: 'c', impressions: 20, trend: [1, 2] }, { keyword: 'a', impressions: 10, trend: [] }, { keyword: 'b', impressions: 10, trend: [1] }]);
  });

  it('keeps the first row of a keyword written twice, compared folded, and counts the repeat', async () => {
    const data = await read(bingKeywordResearchDownload([...KEYWORD_ROWS, ['Hose  Reel', '[1,2,3]', '99999'], ['', '[1]', '5']]));
    assert.equal(data.keywords.find((row) => row.keyword.toLowerCase().includes('hose reel') && row.keyword.length === 9)?.impressions, 3400);
    assert.equal(data.keywords.length, KEYWORD_ROWS.length);
    assert.deepEqual(data.counts, { skipped_rows: 1, merged_rows: 1, beyond_limit: 0 });
  });

  it('cleans keywords as queries: hidden characters removed, whitespace collapsed', async () => {
    const data = await read(bingKeywordResearchDownload([['a \u202e  b\u0007', '[1]', '5']]));
    assert.equal(data.keywords[0].keyword, 'a b');
  });

  it('keeps the keywords with the most impressions up to the limit', async () => {
    const rows = Array.from({ length: MAX_KEYWORDS + 3 }, (_, i) => [`keyword ${i}`, '[1,2]', String(i + 1)]);
    const data = await read(bingKeywordResearchDownload(rows));
    assert.equal(data.keywords.length, MAX_KEYWORDS);
    assert.equal(data.keywords[0].impressions, MAX_KEYWORDS + 3);
    assert.equal(data.counts.beyond_limit, 3);
    assert.equal(keywordImportProblem(record(data), 'bing_keyword_research'), null);
  });

  it('refuses another file, a bad header, a bad trend and a bad count, naming the row and never a value', async () => {
    await assert.rejects(read(csv(['Keyword', 'Impressions'], [['secret value', '5']])), refused(/not a Keyword Research export.*Keyword, Trends, Impressions/));
    await assert.rejects(read(csv(['Keyword', 'Trends', 'Impressions', 'Clicks'], [['secret value', '[1]', '5', '1']])), refused(/not a Keyword Research export/));
    await assert.rejects(read(csv(['Keyword', 'Keyword', 'Impressions'], [['secret value', '[1]', '5']])), refused(/not a Keyword Research export/));
    for (const trend of ['1,2,3', '[1,2,x]', '[1.5]', '[-1]', `[${Array(25).fill(1).join(',')}]`, '']) {
      await assert.rejects(read(bingKeywordResearchDownload([['secret value', trend, '5']])), refused(/row 2, the Trends column is not a list/));
    }
    for (const count of ['', '12.5', '-3', 'many']) {
      await assert.rejects(read(bingKeywordResearchDownload([['ok', '[1]', '5'], ['secret value', '[1]', count]])), refused(/row 3, the Impressions column is not a whole number/));
    }
    await assert.rejects(read('﻿"Keyword","Trends","Impressions"\n"a","[1]","5","extra"\n'), refused(/row 2 has more cells/));
    await assert.rejects(read(bingKeywordResearchDownload([])), (error) => error instanceof ImportError && error.code === 'EMPTY');
    await read(csv(['Keyword', 'Impressions'], [['secret value', '5']])).catch((error) => assert.ok(!String(error.message).includes('secret')));
  });
});

describe('trendDirection and parseTrend', () => {
  it('compares the mean of the last three values with the first three, at 20%', () => {
    assert.equal(trendDirection([10, 10, 10, 0, 0, 12, 12, 12]), 'rising');
    assert.equal(trendDirection([10, 10, 10, 11, 11, 11]), 'flat');
    assert.equal(trendDirection([10, 10, 10, 8, 8, 8]), 'falling');
    assert.equal(trendDirection([10, 10, 10, 9, 9, 9]), 'flat');
    assert.equal(trendDirection([0, 0, 0, 0, 0, 1]), 'rising');
    assert.equal(trendDirection([0, 0, 0, 0, 0, 0]), 'flat');
    assert.equal(trendDirection([1, 2, 3, 4, 5]), null);
    assert.equal(trendDirection([]), null);
  });

  it('reads only a bracketed list of whole numbers', () => {
    assert.deepEqual(parseTrend('[1, 2,3]'), [1, 2, 3]);
    assert.deepEqual(parseTrend('[]'), []);
    assert.equal(parseTrend('[1,,2]'), null);
    assert.equal(parseTrend('(1,2)'), null);
  });
});

describe('keywordImportProblem', () => {
  it('refuses a tampered record, naming the field only', async () => {
    const good = record(await read(bingKeywordResearchDownload()));
    assert.equal(keywordImportProblem({ ...good, period: { start: '2026-11-01', end: '2026-11-30' } }, 'bing_keyword_research'), null);
    const [first, second, ...rest] = good.keywords;
    /** @type {[unknown, RegExp][]} */
    const bad = [
      [{ ...good, extra: 1 }, /fields the plugin does not write/],
      [{ ...good, schema_version: 2 }, /schema_version/],
      [{ ...good, source: 'bing_webmaster_tools' }, /source does not match/],
      [{ ...good, period: { start: '2026-11-30', end: '2026-11-01' } }, /period is not valid/],
      [{ ...good, keywords: [] }, /keywords is not a list/],
      [{ ...good, keywords: [{ ...first, extra: true }, second, ...rest] }, /an entry that is not valid/],
      [{ ...good, keywords: [{ ...first, impressions: -1 }, second, ...rest] }, /an entry that is not valid/],
      [{ ...good, keywords: [{ ...first, trend: [1.5] }, second, ...rest] }, /trend that is not/],
      [{ ...good, keywords: [{ ...first, trend: Array(25).fill(1) }, second, ...rest] }, /trend that is not/],
      [{ ...good, keywords: [{ ...first, keyword: 'two  spaces' }, second, ...rest] }, /not a short line of text/],
      [{ ...good, keywords: [{ ...first, keyword: 'hidden\u202e' }, second, ...rest] }, /not a short line of text/],
      [{ ...good, keywords: [{ ...first, keyword: 'line\nbreak' }, second, ...rest] }, /not a short line of text/],
      [{ ...good, keywords: [second, first, ...rest] }, /not in order/],
      [{ ...good, keywords: [first, { ...second, keyword: 'GARDEN hose reel', impressions: first.impressions }, ...rest] }, /twice/],
      [{ ...good, counts: { skipped_rows: 0, merged_rows: 0 } }, /counts/],
      [{ ...good, file: { ...good.file, sha256: 'x' } }, /file is not/],
    ];
    for (const [value, message] of bad) {
      const problem = String(keywordImportProblem(value, 'bing_keyword_research'));
      assert.match(problem, message);
      assert.ok(!problem.includes('garden'), problem);
    }
    assert.match(String(keywordImportProblem(good, /** @type {any} */ ('social_search_terms'))), /not a keyword research export/);
  });

  it('is saved and loaded under .seekwide/imports, a newer import replacing it, and a tampered file refused', async () => {
    const project = await mkdtemp(path.join(os.tmpdir(), 'seekwide-keywords-store-'));
    try {
      const good = record(await read(bingKeywordResearchDownload()));
      const saved = await saveKeywordImport(project, good);
      assert.equal(saved.relative, '.seekwide/imports/bing_keyword_research.json');
      assert.deepEqual(await loadKeywordImport(project, 'bing_keyword_research'), good);
      const newer = { ...good, imported_at: '2026-12-14T09:00:00.000Z', keywords: good.keywords.slice(0, 1) };
      await saveKeywordImport(project, newer);
      assert.deepEqual(await loadKeywordImport(project, 'bing_keyword_research'), newer);
      await assert.rejects(saveKeywordImport(project, { ...good, keywords: [] }), (error) => /** @type {any} */ (error).code === 'IMPORT_INVALID');
      const stored = JSON.parse(await readFile(saved.file, 'utf8'));
      await writeFile(saved.file, JSON.stringify({ ...stored, keywords: [{ ...stored.keywords[0], keyword: '<b>x</b>  y' }] }));
      await assert.rejects(loadKeywordImport(project, 'bing_keyword_research'), (error) => /** @type {any} */ (error).code === 'IMPORT_CORRUPT' && !String(/** @type {any} */ (error).message).includes('<b>'));
    } finally {
      await rm(project, { recursive: true, force: true });
    }
  });
});
