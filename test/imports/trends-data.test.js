// Google Trends' Related queries download: read, and stored and checked like any import.

import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { ImportError } from '../../plugin/server/src/imports/errors.js';
import { MAX_TRENDS_ROWS, parseChange, trendsFileName, trendsTables } from '../../plugin/server/src/imports/trends-data.js';
import { TRENDS_IMPORT_SCHEMA_VERSION, trendsImportProblem } from '../../plugin/server/src/imports/trends-record.js';
import { readTables } from '../../plugin/server/src/imports/parse.js';
import { loadTrendsImport, saveTrendsImport } from '../../plugin/server/src/store/imports.js';
import { TRENDS_ROWS, googleTrendsRelatedDownload, googleTrendsTimeSeriesDownload, trendsFileName as fileNameOf } from '../helpers/exports.js';

/** @param {Buffer|string} bytes @param {'top'|'rising'|'unknown'} [kind] */
const read = async (bytes, kind = 'top') => trendsTables((await readTables(Buffer.from(bytes))).tables, kind);

/**
 * @param {import('../../plugin/server/src/imports/trends-data.js').TrendsTables} tables
 * @param {'top'|'rising'|'unknown'} [kind]
 */
const list = (tables, kind = 'top') => ({
  kind,
  imported_at: '2026-12-13T09:00:00.000Z',
  file: { path: fileNameOf(kind === 'rising' ? 'rising' : 'top'), format: /** @type {const} */ ('csv'), bytes: 100, sha256: 'a'.repeat(64) },
  period: { start: '2026-11-13', end: '2026-12-13' },
  geo: 'TR',
  ...tables,
});

/** @param {ReturnType<typeof list>[]} lists */
const record = (lists) => ({ schema_version: TRENDS_IMPORT_SCHEMA_VERSION, source: /** @type {const} */ ('google_trends_related'), lists });

/** @param {RegExp} message */
const refused = (message) => (/** @type {unknown} */ error) => error instanceof ImportError && message.test(error.message);

describe('trendsTables', () => {
  it('reads the download: no byte order mark, unquoted numbers, no final line end, Turkish letters, Breakout and grouped percentages', async () => {
    const data = await read(googleTrendsRelatedDownload());
    assert.deepEqual(data.rows, [
      { query: 'örnek arama', interest: 100, change: -50 },
      { query: 'şâhâne öğle', interest: 40, change: 130 },
      { query: 'başka arama', interest: 12, change: 'breakout' },
      { query: 'üçüncü arama', interest: 3, change: 2650 },
      { query: 'ılık çay', interest: 0, change: 0 },
    ]);
    assert.deepEqual(data.counts, { skipped_rows: 0, merged_rows: 0, beyond_limit: 0 });
    assert.equal(trendsImportProblem(record([list(data)])), null);
  });

  it('orders a rising list by its change, breakout first, then by interest', async () => {
    const data = await read(googleTrendsRelatedDownload(), 'rising');
    assert.deepEqual(data.rows.map((row) => row.change), ['breakout', 2650, 130, 0, -50]);
    assert.equal(trendsImportProblem(record([list(data, 'rising')])), null);
  });

  it('reads the download with a byte order mark and with CRLF line ends alike', async () => {
    const plain = await read(googleTrendsRelatedDownload());
    assert.deepEqual(await read(`\ufeff${googleTrendsRelatedDownload()}`), plain);
    assert.deepEqual(await read(googleTrendsRelatedDownload().replace(/\n/g, '\r\n')), plain);
    assert.deepEqual(await read(`\ufeff${googleTrendsRelatedDownload().replace(/\n/g, '\r\n')}\r\n`), plain);
  });

  it('round-trips a rising list with several breakouts of equal interest, ordered by query', async () => {
    const rows = [['c arama', 10, 'Breakout'], ['a arama', 10, 'Breakout'], ['b arama', 10, 'breakout'], ['d arama', 50, 'Breakout'], ['e arama', 90, '-0%']];
    const data = await read(googleTrendsRelatedDownload(rows), 'rising');
    assert.deepEqual(data.rows.map((row) => [row.query, row.change]), [['d arama', 'breakout'], ['a arama', 'breakout'], ['b arama', 'breakout'], ['c arama', 'breakout'], ['e arama', 0]]);
    assert.ok(Object.is(data.rows[4].change, 0));
    const stored = JSON.parse(JSON.stringify(record([list(data, 'rising')])));
    assert.equal(trendsImportProblem(stored), null);
  });

  it('keeps the first row of a query written twice, compared folded, and counts the repeat and an empty query', async () => {
    const data = await read(googleTrendsRelatedDownload([...TRENDS_ROWS, ['ÖRNEK  arama', 5, '1%'], ['', 4, '9%']]));
    assert.equal(data.rows.length, TRENDS_ROWS.length);
    assert.equal(data.rows[0].interest, 100);
    assert.deepEqual(data.counts, { skipped_rows: 1, merged_rows: 1, beyond_limit: 0 });
  });

  it('cleans queries as search queries: hidden characters removed, whitespace collapsed', async () => {
    const data = await read(googleTrendsRelatedDownload([['a \u202e  b\u0007', 5, '1%']]));
    assert.equal(data.rows[0].query, 'a b');
  });

  it('keeps the queries with the most interest up to the limit', async () => {
    const rows = Array.from({ length: MAX_TRENDS_ROWS + 3 }, (_, i) => [`query ${String(i).padStart(3, '0')}`, i % 101, '1%']);
    const data = await read(googleTrendsRelatedDownload(rows));
    assert.equal(data.rows.length, MAX_TRENDS_ROWS);
    assert.equal(data.rows[0].interest, 100);
    assert.equal(data.counts.beyond_limit, 3);
    assert.equal(trendsImportProblem(record([list(data)])), null);
  });

  it('refuses the topics and the interest over time downloads, saying which file to download instead', async () => {
    await assert.rejects(read(googleTrendsRelatedDownload([['secret topic', 100, '5%']], ['topic', 'search interest', 'increase percent'])),
      refused(/Related topics download.*names of things.*not the words people searched.*switch to Related queries/));
    await assert.rejects(read(googleTrendsTimeSeriesDownload()), refused(/Interest over time download.*no searches.*Related queries/));
  });

  it('refuses another file, a bad interest and a bad change, naming the row and never a value', async () => {
    await assert.rejects(read('"Keyword","Trends","Impressions"\n"secret value","[1]","5"'), refused(/not a Related queries download .*"query","search interest","increase percent"/));
    await assert.rejects(read(googleTrendsRelatedDownload([['secret value', 5, '1%']], ['Query', 'Search interest', 'Increase percent'])), refused(/not a Related queries download/));
    for (const interest of ['', '101', '12.5', '-3', 'many']) {
      await assert.rejects(read(googleTrendsRelatedDownload([['ok', 5, '1%'], ['secret value', interest, '1%']])), refused(/row 3, the search interest column is not a whole number from 0 to 100/));
    }
    for (const change of ['', '1.5%', '12', 'Patlama', '1,23%', '%']) {
      await assert.rejects(read(googleTrendsRelatedDownload([['secret value', 5, change]])), refused(/row 2, the increase percent column is neither Breakout nor a whole percentage/));
    }
    await assert.rejects(read('"query","search interest","increase percent"\n"a",5,"1%","extra"'), refused(/row 2 has more cells/));
    await assert.rejects(read(googleTrendsRelatedDownload([])), (error) => error instanceof ImportError && error.code === 'EMPTY');
    await read(googleTrendsRelatedDownload([['secret value', 'x', '1%']])).catch((error) => assert.ok(!String(error.message).includes('secret')));
  });
});

describe('trendsTables with files that are not what a download holds', () => {
  const HEAD = ['query', 'search interest', 'increase percent'];
  /** @param {string} code @param {RegExp} message */
  const coded = (code, message) => (/** @type {any} */ error) => refused(message)(error) && error.code === code;

  it('leaves out blank rows, orders equal queries by their text, and skips a table without rows', () => {
    const data = trendsTables([{ rows: [] }, { rows: [HEAD, ['b', 5, '1%'], ['', '', ''], ['a', 5, '1%'], ['c', 5, '1%']] }], 'top');
    assert.deepEqual([data.rows.map((row) => row.query), data.counts.skipped_rows], [['a', 'b', 'c'], 0]);
  });

  it('refuses two lists in one file, a file without a row, and a change past exact counting or stored as a number', () => {
    assert.throws(() => trendsTables([{ rows: [HEAD, ['a', 5, '1%']] }, { rows: [HEAD, ['b', 5, '1%']] }], 'top'), coded('UNSUPPORTED', /more than one table of related queries/));
    assert.throws(() => trendsTables([{ rows: [] }], 'top'), coded('UNSUPPORTED', /not a Related queries download/));
    for (const change of ['9007199254740993%', 5]) assert.throws(() => trendsTables([{ rows: [HEAD, ['a', 5, change]] }], 'top'), coded('MALFORMED', /row 2, the increase percent column/), String(change));
  });
});

describe('parseChange and trendsFileName', () => {
  it('reads Breakout and whole percentages with a comma between thousands', () => {
    assert.equal(parseChange('Breakout'), 'breakout');
    assert.equal(parseChange('-50%'), -50);
    assert.equal(parseChange('0%'), 0);
    assert.equal(parseChange('+9%'), 9);
    assert.equal(parseChange('2,650%'), 2650);
    assert.equal(parseChange('1,234,567%'), 1234567);
    assert.ok(Object.is(parseChange('-0%'), 0));
    assert.equal(parseChange('2650'), null);
    assert.equal(parseChange('2.650%'), null);
  });

  it('takes the kind, the dates and the region from the name Google Trends gives the file', () => {
    assert.deepEqual(trendsFileName(fileNameOf('top')), { kind: 'top', period: { start: '2026-11-13', end: '2026-12-13' }, geo: 'TR' });
    assert.deepEqual(trendsFileName('searched_with_rising-searches_queries_US-CA_20261113-1200_20261213-1200 (1).csv'), { kind: 'rising', period: { start: '2026-11-13', end: '2026-12-13' }, geo: 'US-CA' });
    assert.deepEqual(trendsFileName('searched_with_rising-searches_queries_20261113-1200_20261213-1200.csv'), { kind: 'rising', period: { start: '2026-11-13', end: '2026-12-13' }, geo: null });
    assert.deepEqual(trendsFileName('my rising-searches.csv'), { kind: 'rising', period: null, geo: null });
    assert.deepEqual(trendsFileName('searched_with_top-searches_queries_TR_20261313-1200_20261213-1200.csv'), { kind: 'top', period: null, geo: 'TR' });
    assert.deepEqual(trendsFileName('searched_with_top-searches_queries_TR_20261213-1200_20261113-1200.csv'), { kind: 'top', period: null, geo: 'TR' });
    assert.deepEqual(trendsFileName('related.csv'), { kind: 'unknown', period: null, geo: null });
    // The dates are read apart from the region: a metro area is a region, an unreadable region is null with the dates kept.
    assert.deepEqual(trendsFileName('searched_with_top-searches_queries_US-NY-501_20251213-1200_20261213-1200.csv'), { kind: 'top', period: { start: '2025-12-13', end: '2026-12-13' }, geo: 'US-NY-501' });
    assert.deepEqual(trendsFileName('searched_with_top-searches_queries_Worldwide-x_20251213-1200_20261213-1200.csv'), { kind: 'top', period: { start: '2025-12-13', end: '2026-12-13' }, geo: null });
  });
});

describe('trendsImportProblem', () => {
  it('refuses a tampered record, naming the field only', async () => {
    const rising = list(await read(googleTrendsRelatedDownload(), 'rising'), 'rising');
    const top = list(await read(googleTrendsRelatedDownload()));
    const good = record([rising, top]);
    assert.equal(trendsImportProblem(good), null);
    assert.equal(trendsImportProblem(record([{ ...top, kind: 'unknown', period: null, geo: null, file: { ...top.file, path: 'related.csv' } }])), null);
    const [first, second, ...rest] = top.rows;
    /** @type {[unknown, RegExp][]} */
    const bad = [
      [{ ...good, extra: 1 }, /fields the plugin does not write/],
      [{ ...good, schema_version: 2 }, /schema_version/],
      [{ ...good, source: 'bing_keyword_research' }, /source does not match/],
      [{ ...good, lists: [] }, /lists is not a list/],
      [{ ...good, lists: [top, rising] }, /one of each kind in order/],
      [{ ...good, lists: [top, top] }, /one of each kind in order/],
      [record([{ ...top, kind: 'weekly' }]), /kind that is not/],
      [record([{ ...top, extra: true }]), /lists\[0\] has fields/],
      [record([{ ...top, imported_at: 'yesterday' }]), /imported_at/],
      [record([{ ...top, file: { ...top.file, path: '/Users/someone/searched.csv' } }]), /file that is not a valid/],
      [record([{ ...top, file: { ...top.file, sha256: 'x' } }]), /file that is not a valid/],
      [record([{ ...top, period: { start: '2026-12-13', end: '2026-11-13' } }]), /period that is not valid/],
      [record([{ ...top, geo: 'turkey' }]), /geo that is not a region code/],
      [record([{ ...top, rows: [] }]), /rows that are not a list/],
      [record([{ ...top, rows: [{ ...first, interest: 101 }, second, ...rest] }]), /a row that is not valid/],
      [record([{ ...top, rows: [{ ...first, extra: 1 }, second, ...rest] }]), /a row that is not valid/],
      [record([{ ...top, rows: [{ ...first, change: '50%' }, second, ...rest] }]), /neither breakout nor a whole percentage/],
      [record([{ ...top, rows: [{ ...first, change: 1.5 }, second, ...rest] }]), /neither breakout nor a whole percentage/],
      [record([{ ...top, rows: [{ ...first, query: 'two  spaces' }, second, ...rest] }]), /not a short line of text/],
      [record([{ ...top, rows: [{ ...first, query: 'hidden\u202e' }, second, ...rest] }]), /not a short line of text/],
      [record([{ ...top, rows: [{ ...first, query: 'line\nbreak' }, second, ...rest] }]), /not a short line of text/],
      [record([{ ...top, rows: [second, first, ...rest] }]), /not in order/],
      [record([{ ...top, rows: [first, { ...second, query: 'ÖRNEK arama', interest: first.interest }, ...rest] }]), /twice/],
      [record([{ ...top, counts: { skipped_rows: 0, merged_rows: 0 } }]), /counts/],
    ];
    for (const [value, message] of bad) {
      const problem = String(trendsImportProblem(value));
      assert.match(problem, message);
      assert.ok(!problem.includes('örnek') && !problem.includes('Users'), problem);
    }
  });

  it('is saved and loaded under .seekwide/imports, a newer record replacing it, and a tampered file refused', async () => {
    const project = await mkdtemp(path.join(os.tmpdir(), 'seekwide-trends-store-'));
    try {
      const good = record([list(await read(googleTrendsRelatedDownload()))]);
      const saved = await saveTrendsImport(project, good);
      assert.equal(saved.relative, '.seekwide/imports/google_trends_related.json');
      assert.deepEqual(await loadTrendsImport(project), good);
      const newer = { ...good, lists: [{ ...good.lists[0], imported_at: '2026-12-14T09:00:00.000Z', rows: good.lists[0].rows.slice(0, 1) }] };
      await saveTrendsImport(project, newer);
      assert.deepEqual(await loadTrendsImport(project), newer);
      await assert.rejects(saveTrendsImport(project, { ...good, lists: [] }), (error) => /** @type {any} */ (error).code === 'IMPORT_INVALID');
      const stored = JSON.parse(await readFile(saved.file, 'utf8'));
      await writeFile(saved.file, JSON.stringify({ ...stored, lists: [{ ...stored.lists[0], rows: [{ ...stored.lists[0].rows[0], query: '<b>x</b>  y' }] }] }));
      await assert.rejects(loadTrendsImport(project), (error) => /** @type {any} */ (error).code === 'IMPORT_CORRUPT' && !String(/** @type {any} */ (error).message).includes('<b>'));
    } finally {
      await rm(project, { recursive: true, force: true });
    }
  });
});
