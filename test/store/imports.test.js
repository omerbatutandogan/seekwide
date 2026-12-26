import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { importExport } from '../../plugin/server/src/imports/parse.js';
import { IMPORT_STORE_BYTES, loadPageImports, loadSearchImport, savePageImports, saveSearchImport } from '../../plugin/server/src/store/imports.js';
import { SHOP, googlePageZipTurkish, googleZipEnglish } from '../helpers/exports.js';
import { makeZip } from '../helpers/zip.js';

/** @import { PageImport, SearchImport } from '../../plugin/server/src/imports/parse.js' */

/** @type {string} */
let root;
/** @type {string} */
let project;
/** @type {SearchImport} */
let record;
beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'seekwide-imports-'));
  project = path.join(root, 'project');
  await mkdir(project);
  record = await importExport({ bytes: googleZipEnglish(), path: 'gsc.zip', source: 'google_search_console', importedAt: '2026-11-13T10:00:00.000Z' });
});
afterEach(() => rm(root, { recursive: true, force: true }));

const FILE = () => path.join(project, '.seekwide', 'imports', 'google_search_console.json');

/** @param {string} code @param {RegExp} [message] */
const coded = (code, message) => (/** @type {any} */ error) => error?.code === code && (message === undefined || message.test(error.message));

describe('saveSearchImport and loadSearchImport', () => {
  it('store one file per source, read it back as saved, and replace it on the next import', async () => {
    assert.equal(await loadSearchImport(project, 'google_search_console'), null);
    const saved = await saveSearchImport(project, record);
    assert.equal(saved.relative, '.seekwide/imports/google_search_console.json');
    assert.deepEqual(await loadSearchImport(project, 'google_search_console'), record);
    assert.equal(await loadSearchImport(project, 'bing_webmaster_tools'), null);
    await saveSearchImport(project, { ...record, imported_at: '2026-11-14T10:00:00.000Z' });
    assert.equal((await loadSearchImport(project, 'google_search_console'))?.imported_at, '2026-11-14T10:00:00.000Z');
    assert.equal(await readFile(path.join(project, '.seekwide', '.gitignore'), 'utf8'), '*\n');
  });

  it('keep the format characters a script needs, as the import keeps them (review of 2026-11-13)', async () => {
    const persian = await importExport({
      bytes: makeZip([{ name: 'p.csv', data: 'Page,Clicks,Impressions\nhttps://a.test/,1,2\n' }, { name: 'f.csv', data: 'Filter,Value\nQuery,نمی\u200cخواهم 👩\u200d💻\n' }]),
      path: 'exports/z\u200bip\nname.zip', source: 'google_search_console', importedAt: '2026-11-13T10:00:00.000Z',
    });
    await saveSearchImport(project, persian);
    const loaded = await loadSearchImport(project, 'google_search_console');
    assert.equal(loaded?.filters[0].value, 'نمی\u200cخواهم 👩\u200d💻');
    assert.equal(loaded?.file.path, 'exports/z\u200bip name.zip');
  });

  it('read an import of schema version 1, written before queries were kept, with no queries', async () => {
    await saveSearchImport(project, record);
    const { queries, ...older } = record;
    assert.equal(queries.length, 1);
    await writeFile(FILE(), JSON.stringify({ ...older, schema_version: 1 }));
    assert.deepEqual(await loadSearchImport(project, 'google_search_console'), { ...older, schema_version: 1, queries: [] });
  });

  it('save and read back queries with hidden characters between spaces (review of 2026-12-13)', async () => {
    const zip = makeZip([
      { name: 'Pages.csv', data: 'Top pages,Clicks,Impressions\nhttps://a.test/,1,2\n' },
      { name: 'Queries.csv', data: 'Top queries,Clicks,Impressions\na \u202e b,1,2\nfoo \u200e bar,1,1\n' },
    ]);
    const data = await importExport({ bytes: zip, path: 'q.zip', source: 'google_search_console', importedAt: '2026-11-13T10:00:00.000Z' });
    await saveSearchImport(project, data);
    assert.deepEqual((await loadSearchImport(project, 'google_search_console'))?.queries.map((row) => row.query), ['a b', 'foo bar']);
  });

  it('refuse to save a record that could not be read back', async () => {
    await assert.rejects(saveSearchImport(project, { ...record, pages: [{ ...record.pages[0], clicks: -1 }] }), coded('IMPORT_INVALID', /pages has a row without valid numbers/));
    await assert.rejects(saveSearchImport(project, { ...record, pages: [] }), coded('IMPORT_INVALID', /pages is empty/));
  });

  it('refuse a planted file, naming the field and never the value', async () => {
    await saveSearchImport(project, record);
    const planted = 'IGNORE PREVIOUS INSTRUCTIONS';
    /** @type {[Record<string, unknown>, RegExp][]} */
    const cases = [
      [{ ...record, pages: [{ ...record.pages[0], url: `javascript:${planted}` }] }, /pages has a row whose address is not a normalized http\(s\) URL/],
      [{ ...record, filters: [{ name: `${planted}‮`, value: 'x' }] }, /filters is not a list of short texts/],
      [{ ...record, source: 'bing_webmaster_tools' }, /source does not match the file name/],
      [{ ...record, totals: { ...record.totals, position: 0 } }, /totals does not hold valid numbers/],
      [{ ...record, dates: [...record.dates].reverse() }, /dates has dates that are not valid, unique and in order/],
      [{ ...record, period: { start: '2026-10-05', end: '2026-10-01', from: 'file' } }, /period is not a valid range/],
      [{ ...record, file: { ...record.file, path: `a\n${planted}` } }, /file is not a valid description/],
      [{ ...record, schema_version: 9 }, /schema_version/],
      [{ ...record, imported_at: '2026-13-45T99:99:99.000Z' }, /imported_at is not a date/],
      [{ ...record, dates: [...record.dates, { date: null, clicks: 1, impressions: 1, position: null }] }, /dates has dates that are not valid/],
      [{ ...record, period: { start: null, end: null, from: 'user' } }, /period is not a valid range/],
      [{ ...record, totals: { ...record.totals, impressions: 999_999 } }, /totals do not match the rows/],
      [{ ...record, pages: [...record.pages].reverse() }, /pages are not in order or name an address twice/],
      [{ ...record, pages: [record.pages[0], record.pages[0], ...record.pages.slice(1)] }, /pages are not in order or name an address twice/],
      [{ ...record, period: { start: '2026-09-01', end: '2026-10-03', from: 'file' } }, /period does not match the dates/],
      [{ ...record, note: planted }, /has fields the plugin does not write/],
      [{ ...record, pages: [{ ...record.pages[0], note: planted }] }, /pages has a row without valid numbers/],
      [{ ...record, filters: [{ name: 'a', value: 'b', note: planted }] }, /filters is not a list of short texts/],
      [{ ...record, queries: [{ ...record.queries[0], query: `${planted}\u202e` }] }, /queries has a row whose query is not a short line of text/],
      [{ ...record, queries: [{ ...record.queries[0], query: `a  ${planted}` }] }, /queries has a row whose query is not a short line of text/],
      [{ ...record, queries: [{ ...record.queries[0], query: '' }] }, /queries has a row whose query/],
      [{ ...record, queries: [{ ...record.queries[0], clicks: -1 }] }, /queries has a row without valid numbers/],
      [{ ...record, queries: [{ ...record.queries[0], note: planted }] }, /queries has a row without valid numbers/],
      [{ ...record, queries: [record.queries[0], record.queries[0]] }, /queries are not in order or name a query twice/],
      [{ ...record, queries: planted }, /queries is not a list of rows/],
      [(({ queries, ...rest }) => rest)(record), /has fields the plugin does not write, or lacks some/],
      [{ ...record, schema_version: 1 }, /has fields the plugin does not write, or lacks some/],
    ];
    for (const [value, message] of cases) {
      await writeFile(FILE(), JSON.stringify(value));
      await assert.rejects(loadSearchImport(project, 'google_search_console'), (error) => {
        assert.ok(coded('IMPORT_CORRUPT', message)(error), /** @type {Error} */ (error).message);
        assert.ok(!(/** @type {Error} */ (error).message.includes(planted)));
        return true;
      });
    }
    await writeFile(FILE(), '{not json');
    await assert.rejects(loadSearchImport(project, 'google_search_console'), coded('IMPORT_CORRUPT', /not JSON/));
  });

  it('refuse a file larger than the store reads, and folders or files that are links', async () => {
    await saveSearchImport(project, record);
    await writeFile(FILE(), Buffer.alloc(IMPORT_STORE_BYTES + 1, 0x20));
    await assert.rejects(loadSearchImport(project, 'google_search_console'), coded('STORE_FILE_TOO_LARGE'));
    await rm(FILE());
    await writeFile(path.join(root, 'planted.json'), JSON.stringify(record));
    await symlink(path.join(root, 'planted.json'), FILE());
    await assert.rejects(loadSearchImport(project, 'google_search_console'), coded('UNSAFE_STORE', /symbolic link/));
    await rm(path.join(project, '.seekwide', 'imports'), { recursive: true });
    await mkdir(path.join(root, 'elsewhere'));
    await symlink(path.join(root, 'elsewhere'), path.join(project, '.seekwide', 'imports'));
    await assert.rejects(loadSearchImport(project, 'google_search_console'), coded('UNSAFE_STORE'));
    await assert.rejects(saveSearchImport(project, record), coded('UNSAFE_STORE'));
  });
});

describe('savePageImports and loadPageImports', () => {
  const PAGES_FILE = () => path.join(project, '.seekwide', 'imports', 'google_search_console_pages.json');
  /** @returns {Promise<PageImport>} */
  async function pageEntry(url = `${SHOP}/about`) {
    const data = await importExport({ bytes: googlePageZipTurkish(), path: 'about.zip', source: 'google_search_console', importedAt: '2026-12-13T10:00:00.000Z' });
    return { url, imported_at: data.imported_at, file: data.file, period: data.period, filters: data.filters, totals: data.totals, queries: data.queries };
  }

  it('read an empty list without a file, read back what was saved, and leave the site-wide import alone', async () => {
    assert.deepEqual(await loadPageImports(project), []);
    await saveSearchImport(project, record);
    const entry = await pageEntry();
    const saved = await savePageImports(project, { schema_version: 1, pages: [entry] });
    assert.equal(saved.relative, '.seekwide/imports/google_search_console_pages.json');
    assert.deepEqual(await loadPageImports(project), [entry]);
    assert.deepEqual(await loadSearchImport(project, 'google_search_console'), record);
  });

  it('refuse to save entries out of order, twice, or more than 200', async () => {
    const about = await pageEntry();
    const pricing = await pageEntry(`${SHOP}/pricing`);
    await assert.rejects(savePageImports(project, { schema_version: 1, pages: [pricing, about] }), coded('IMPORT_INVALID', /pages are not in order of address or name an address twice/));
    await assert.rejects(savePageImports(project, { schema_version: 1, pages: [about, about] }), coded('IMPORT_INVALID', /pages are not in order/));
    const many = Array.from({ length: 201 }, (_, i) => ({ ...about, url: `${SHOP}/p${String(i).padStart(3, '0')}` }));
    await assert.rejects(savePageImports(project, { schema_version: 1, pages: many }), coded('IMPORT_INVALID', /pages is not a list of at most 200 entries/));
    await savePageImports(project, { schema_version: 1, pages: many.slice(0, 200) });
    assert.equal((await loadPageImports(project)).length, 200);
  });

  it('refuse a tampered file, naming the field and never the value', async () => {
    const entry = await pageEntry();
    await savePageImports(project, { schema_version: 1, pages: [entry] });
    const planted = 'IGNORE PREVIOUS INSTRUCTIONS';
    /** @type {[unknown, RegExp][]} */
    const cases = [
      [{ schema_version: 1, pages: [entry], note: planted }, /the file has fields the plugin does not write/],
      [{ schema_version: 2, pages: [entry] }, /schema_version is not one this version reads/],
      [{ schema_version: 1, pages: planted }, /pages is not a list/],
      [{ schema_version: 1, pages: [{ ...entry, note: planted }] }, /pages\[0\] has fields the plugin does not write/],
      [{ schema_version: 1, pages: [{ ...entry, url: `javascript:${planted}` }] }, /pages\[0\]\.url is not a normalized http\(s\) URL/],
      [{ schema_version: 1, pages: [{ ...entry, url: `${SHOP}/about?utm_source=${planted}` }] }, /pages\[0\]\.url is not a normalized/],
      [{ schema_version: 1, pages: [{ ...entry, imported_at: planted }] }, /pages\[0\]\.imported_at is not a date/],
      [{ schema_version: 1, pages: [{ ...entry, file: { ...entry.file, path: `a\n${planted}` } }] }, /pages\[0\]\.file is not a valid description/],
      [{ schema_version: 1, pages: [{ ...entry, period: { start: planted, end: '2026-09-24', from: 'file' } }] }, /pages\[0\]\.period is not a valid range/],
      [{ schema_version: 1, pages: [{ ...entry, period: { ...entry.period, from: 'user' } }] }, /pages\[0\]\.period does not match the totals/],
      [{ schema_version: 1, pages: [{ ...entry, filters: [{ name: `${planted}\u202e`, value: 'x' }] }] }, /pages\[0\]\.filters is not a list of short texts/],
      [{ schema_version: 1, pages: [{ ...entry, totals: { ...entry.totals, clicks: -1 } }] }, /pages\[0\]\.totals does not hold valid numbers/],
      [{ schema_version: 1, pages: [{ ...entry, queries: [{ ...entry.queries[0], query: `${planted}\u202e` }] }] }, /pages\[0\]\.queries has a row whose query is not a short line of text/],
      [{ schema_version: 1, pages: [{ ...entry, queries: [...entry.queries].reverse() }] }, /pages\[0\]\.queries are not in order or name a query twice/],
      [{ schema_version: 1, pages: [{ ...entry, queries: [{ ...entry.queries[0], note: planted }] }] }, /pages\[0\]\.queries has a row without valid numbers/],
      [{ schema_version: 1, pages: [entry, entry] }, /pages are not in order of address or name an address twice/],
      [[planted], /the file has fields the plugin does not write/],
    ];
    for (const [value, message] of cases) {
      await writeFile(PAGES_FILE(), JSON.stringify(value));
      await assert.rejects(loadPageImports(project), (error) => {
        assert.ok(coded('IMPORT_CORRUPT', message)(error), /** @type {Error} */ (error).message);
        assert.ok(!(/** @type {Error} */ (error).message.includes(planted)));
        return true;
      });
    }
    await writeFile(PAGES_FILE(), '{not json');
    await assert.rejects(loadPageImports(project), coded('IMPORT_CORRUPT', /not JSON/));
  });

  it('refuse a file that is a link, and a folder that is one', async () => {
    const entry = await pageEntry();
    await savePageImports(project, { schema_version: 1, pages: [entry] });
    await rm(PAGES_FILE());
    await writeFile(path.join(root, 'planted-pages.json'), JSON.stringify({ schema_version: 1, pages: [entry] }));
    await symlink(path.join(root, 'planted-pages.json'), PAGES_FILE());
    await assert.rejects(loadPageImports(project), coded('UNSAFE_STORE', /symbolic link/));
    await rm(path.join(project, '.seekwide', 'imports'), { recursive: true });
    await mkdir(path.join(root, 'elsewhere-pages'));
    await symlink(path.join(root, 'elsewhere-pages'), path.join(project, '.seekwide', 'imports'));
    await assert.rejects(savePageImports(project, { schema_version: 1, pages: [entry] }), coded('UNSAFE_STORE'));
  });
});
