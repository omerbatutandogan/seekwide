// Search terms on social platforms, from a table the user filled in, stored and checked like any import.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ImportError } from '../../plugin/server/src/imports/errors.js';
import { readTables } from '../../plugin/server/src/imports/parse.js';
import { SOCIAL_PLATFORMS, TEMPLATE_HEADER, socialTables } from '../../plugin/server/src/imports/social-data.js';
import { SOCIAL_IMPORT_SCHEMA_VERSION, socialImportProblem } from '../../plugin/server/src/imports/social-record.js';
import { csv, googleXlsx } from '../helpers/exports.js';
import { makeXlsx } from '../helpers/zip.js';

/** @param {Buffer|string} bytes */
const read = async (bytes) => socialTables((await readTables(Buffer.from(bytes))).tables);
const HEADER = TEMPLATE_HEADER.split(',');

/** @param {import('../../plugin/server/src/imports/social-data.js').SocialTables} tables */
const record = (tables) => ({
  schema_version: SOCIAL_IMPORT_SCHEMA_VERSION,
  source: /** @type {const} */ ('social_search_terms'),
  imported_at: '2026-12-03T09:00:00.000Z',
  file: { path: 'social.csv', format: /** @type {const} */ ('csv'), bytes: 100, sha256: 'a'.repeat(64) },
  period: { start: '2026-11-01', end: '2026-11-30' },
  ...tables,
});

/** @param {RegExp} message */
const refused = (message) => (/** @type {unknown} */ error) => error instanceof ImportError && message.test(error.message);

describe('socialTables', () => {
  it('reads the template: platforms in report order, most views first, then the largest share, then the term', async () => {
    const data = await read(csv(HEADER, [
      ['Instagram', 'turkish nuts', '', ''],
      ['TikTok', 'malatya apricot', '', '12.5'],
      ['TikTok', 'dried apricots', '1,200', ''],
      ['TikTok', 'apricot snack', '', '30,5 %'],
      ['Pinterest', 'healthy snacks', '40', ''],
      ['tik tok', 'Apricot jam', '', ''],
    ]));
    assert.deepEqual(data.rows, [
      { platform: 'tiktok', term: 'dried apricots', views: 1200, share: null },
      { platform: 'tiktok', term: 'apricot snack', views: null, share: 30.5 },
      { platform: 'tiktok', term: 'malatya apricot', views: null, share: 12.5 },
      { platform: 'tiktok', term: 'Apricot jam', views: null, share: null },
      { platform: 'instagram', term: 'turkish nuts', views: null, share: null },
      { platform: 'pinterest', term: 'healthy snacks', views: 40, share: null },
    ]);
    assert.deepEqual(data.counts, { skipped_rows: 0, merged_rows: 0 });
    assert.equal(socialImportProblem(record(data), 'social_search_terms'), null);
  });

  it('reads Turkish headers, semicolons and a table without the optional columns', async () => {
    const turkish = await read(csv(['Platform', 'Arama terimi', 'Görüntülenme', 'Pay (%)'], [['Facebook', 'kuru kayısı', '7', '5,5']], ';'));
    assert.deepEqual(turkish.rows, [{ platform: 'facebook', term: 'kuru kayısı', views: 7, share: 5.5 }]);
    const bare = await read(csv(['Platform', 'Search term'], [['X', 'apricots'], ['Twitter', 'nuts'], ['Reddit', 'snacks']]));
    assert.deepEqual(bare.rows.map((row) => [row.platform, row.term, row.views, row.share]), [['x', 'apricots', null, null], ['x', 'nuts', null, null], ['reddit', 'snacks', null, null]]);
  });

  it('reads the matching sheet of an Excel workbook, with numbers as numbers', async () => {
    const data = await read(makeXlsx([
      { name: 'Notes', rows: [['Where', 'What'], ['TikTok', 'copied 2026-11-30']] },
      { name: 'Terms', rows: [HEADER, ['TikTok', 'apricot', 15, 20.25], ['Threads', 'nuts', 3, '']] },
    ]));
    assert.deepEqual(data.rows, [{ platform: 'tiktok', term: 'apricot', views: 15, share: 20.25 }, { platform: 'threads', term: 'nuts', views: 3, share: null }]);
  });

  it('combines a term repeated on one platform: views add up, the share is left out', async () => {
    const data = await read(csv(HEADER, [
      ['TikTok', 'apricot', '10', '50'],
      ['TikTok', 'Apricot ', '5', '20'],
      ['Instagram', 'apricot', '', '10'],
      ['TikTok', 'nuts', '4', ''],
      ['TikTok', 'nuts', '', ''],
      ['TikTok', '', '9', ''],
      ['', '', '', ''],
    ]));
    assert.deepEqual(data.rows, [
      { platform: 'tiktok', term: 'apricot', views: 15, share: null },
      { platform: 'tiktok', term: 'nuts', views: null, share: null },
      { platform: 'instagram', term: 'apricot', views: null, share: 10 },
    ]);
    assert.deepEqual(data.counts, { skipped_rows: 1, merged_rows: 2 });
  });

  it('keeps a long term to its first 100 characters and collapses its spaces', async () => {
    const data = await read(csv(HEADER, [['TikTok', `  dried   ${'a'.repeat(200)}`, '', '']]));
    assert.equal(data.rows[0].term.length, 100);
    assert.ok(data.rows[0].term.startsWith('dried a'));
  });

  it('refuses what is not the template, naming what to make instead', async () => {
    await assert.rejects(read(googleXlsx()), refused(/no table with the columns Platform and Search term.*Platform,Search term,Views,Share \(%\)/));
    await assert.rejects(read(csv(HEADER, [['YouTube', 'apricot', '', '']])), refused(/Platform of row 2 is not one Seekwide knows.*TikTok, Instagram.*YouTube Studio/));
    await assert.rejects(read(csv(HEADER, [['', 'apricot', '', '']])), refused(/Platform of row 2/));
    await assert.rejects(read(csv(HEADER, [['TikTok', 'apricot', '1.5', '']])), refused(/row 2 has views that are not a whole number/));
    await assert.rejects(read(csv(HEADER, [['TikTok', 'apricot', '', '120']])), refused(/row 2 has a share/));
    await assert.rejects(read(csv(HEADER, [['TikTok', 'apricot', '', 'half']])), refused(/row 2 has a share/));
    await assert.rejects(read(csv(HEADER, [['TikTok', '', '', '']])), refused(/no search term/));
    await assert.rejects(read(csv(HEADER, [['TikTok', 'apricot', '1', '2', 'extra']])), refused(/more values than the header/));
    await assert.rejects(read(makeXlsx([{ name: 'A', rows: [HEADER, ['TikTok', 'a', 1, 1]] }, { name: 'B', rows: [HEADER, ['TikTok', 'b', 1, 1]] }])), refused(/more than one table/));
  });

  it('knows every platform by its own name', async () => {
    const data = await read(csv(HEADER, SOCIAL_PLATFORMS.map((platform, i) => [platform.toUpperCase(), `term ${i}`, '', ''])));
    assert.deepEqual(data.rows.map((row) => row.platform), [...SOCIAL_PLATFORMS]);
  });
});

describe('socialImportProblem', () => {
  it('refuses a stored file the plugin would not write, naming the field and never the value', async () => {
    const good = record(await read(csv(HEADER, [['TikTok', 'apricot', '10', ''], ['TikTok', 'nuts', '5', '']])));
    assert.equal(socialImportProblem(good, 'social_search_terms'), null);
    assert.equal(socialImportProblem({ ...good, period: null }, 'social_search_terms'), null);
    /** @type {[unknown, RegExp][]} */
    const bad = [
      [{ ...good, extra: 1 }, /fields the plugin does not write/],
      [{ ...good, schema_version: 2 }, /schema_version/],
      [{ ...good, imported_at: 'yesterday' }, /imported_at/],
      [{ ...good, period: { start: '2026-12-01', end: '2026-11-01' } }, /period/],
      [{ ...good, file: { ...good.file, sha256: 'x' } }, /file is not a valid description/],
      [{ ...good, rows: [] }, /rows is not a list/],
      [{ ...good, rows: [{ ...good.rows[0], platform: 'youtube' }] }, /entry that is not valid/],
      [{ ...good, rows: [{ ...good.rows[0], term: 'a\nb' }] }, /entry that is not valid/],
      [{ ...good, rows: [{ ...good.rows[0], share: 101 }] }, /entry that is not valid/],
      [{ ...good, rows: [{ ...good.rows[0], views: -1 }] }, /entry that is not valid/],
      [{ ...good, rows: [good.rows[0], { ...good.rows[0], term: 'APRICOT', views: 1 }] }, /names a term twice/],
      [{ ...good, rows: [...good.rows].reverse() }, /not in order/],
      [{ ...good, counts: { skipped_rows: 0 } }, /counts/],
    ];
    for (const [value, message] of bad) assert.match(String(socialImportProblem(value, 'social_search_terms')), message);
    assert.match(String(socialImportProblem(good, /** @type {any} */ ('youtube_search_terms'))), /not a table of social search terms/);
  });
});
