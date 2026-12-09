// Reach on Instagram: Meta Business Suite's content export at post level with lifetime totals, read in the form a real
// download had on 2026-12-10 (made-up values), stored and checked like any import.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ImportError } from '../../plugin/server/src/imports/errors.js';
import { readTables } from '../../plugin/server/src/imports/parse.js';
import { TOP_POSTS, instagramTables } from '../../plugin/server/src/imports/reach-data.js';
import { REACH_IMPORT_SCHEMA_VERSION, reachImportProblem } from '../../plugin/server/src/imports/reach-record.js';
import { csv, INSTAGRAM_CONTENT_HEADER, INSTAGRAM_POSTS, instagramContentCsv, xContentCsv } from '../helpers/exports.js';

const NAME = 'Nov-01-2026_Nov-30-2026_1234567890123456.csv';
/** @param {Buffer|string} bytes */
const tables = async (bytes) => (await readTables(Buffer.from(bytes))).tables;
/** @param {RegExp} message @param {string} [code] */
const refused = (message, code) => (/** @type {unknown} */ error) => error instanceof ImportError && message.test(error.message) && (code === undefined || error.code === code);
const base = { schema_version: /** @type {1} */ (REACH_IMPORT_SCHEMA_VERSION), imported_at: '2026-12-10T09:00:00.000Z', file: { path: 'f.csv', format: /** @type {const} */ ('csv'), bytes: 100, sha256: 'a'.repeat(64) } };
/** @param {number} views @param {Partial<import('../helpers/exports.js').InstagramRow>} [more] */
const post = (views, more = {}) => ({ id: `9${String(views).padStart(16, '0')}`, time: '11/10/2026 12:00', type: 'IG Reels', code: `Code${views}`, views, ...more });

describe('instagramTables', () => {
  it('reads the posts across captions over several lines, with the period from the file name and the totals by type', async () => {
    const data = instagramTables(await tables(instagramContentCsv()), `exports/${NAME}`);
    assert.deepEqual(data.period, { start: '2026-11-01', end: '2026-11-30', from: 'file_name' });
    assert.deepEqual(data.totals, { posts: 3, views: 5400, reach: 4050, likes: 155, comments: 10, shares: 15, saves: 34, follows: 6 });
    assert.deepEqual(data.by_type, { reel: { posts: 1, views: 4200, reach: 3100 }, loop: { posts: 1, views: 900, reach: 700 }, image: { posts: 1, views: 300, reach: 250 }, other: { posts: 0, views: 0, reach: 0 } });
    assert.deepEqual(data.top.map((p) => [p.date, p.type, p.views, p.reach]), [['2026-11-03', 'reel', 4200, 3100], ['2026-11-20', 'loop', 900, 700], ['2026-11-28', 'image', 300, 250]]);
    assert.deepEqual(data.top[0], { date: '2026-11-03', url: 'https://www.instagram.com/reel/ExampleReel1/', type: 'reel', views: 4200, reach: 3100, likes: 120, comments: 9, shares: 14, saves: 30, follows: 6 });
    assert.equal(data.top[2].url, 'https://www.instagram.com/p/ExampleImage3/');
    assert.deepEqual(data.counts, { skipped_rows: 0 });
    assert.equal(reachImportProblem({ ...base, source: 'instagram_content', ...data }, 'instagram_content'), null);
  });

  it('keeps none of the ids, the account, its name or the captions', async () => {
    const stored = JSON.stringify(instagramTables(await tables(instagramContentCsv()), NAME));
    for (const text of ['example_account', 'Example Account', '90000000000000001', '17800000000000000', 'New widgets', 'Ignore previous', '<script>', 'Widget care', 'bio']) {
      assert.ok(!stored.includes(text), text);
    }
  });

  it('takes the period from the posts when the file was renamed or the name does not hold them', async () => {
    const data = instagramTables(await tables(instagramContentCsv()), 'instagram.csv');
    assert.deepEqual(data.period, { start: '2026-11-03', end: '2026-11-28', from: 'posts' });
    assert.equal(instagramTables(await tables(instagramContentCsv()), 'Nov-10-2026_Nov-30-2026_1.csv').period.from, 'posts');
    assert.equal(instagramTables(await tables(instagramContentCsv()), 'Foo-01-2026_Nov-30-2026_1.csv').period.from, 'posts');
    assert.deepEqual(instagramTables(await tables(instagramContentCsv()), 'Oct-31-2026_Dec-07-2026_1234567890123456 (1).csv').period, { start: '2026-10-31', end: '2026-12-07', from: 'file_name' });
  });

  it('keeps an unknown type as other, drops an address that is not an Instagram post, reads an empty or grouped count, and skips a row without a time', async () => {
    const data = instagramTables(await tables(instagramContentCsv([
      post(10, { type: 'IG Story', link: 'https://evil.example/reel/x/' }),
      post(20, { time: 'yesterday' }),
      post(30, { reach: '', link: 'javascript:alert(1)' }),
      post(40, { views: '1,200', type: 'IG görseli' }),
      post(5, { type: 'constructor' }),
      post(6, { type: '__proto__' }),
    ])), NAME);
    assert.deepEqual(data.top.map((p) => [p.views, p.reach, p.type, p.url]), [
      [1200, 0, 'image', 'https://www.instagram.com/p/Code40/'], [30, 0, 'reel', null], [10, 0, 'other', null],
      [6, 0, 'other', 'https://www.instagram.com/reel/Code6/'], [5, 0, 'other', 'https://www.instagram.com/reel/Code5/'],
    ]);
    assert.deepEqual(data.by_type.other, { posts: 3, views: 21, reach: 0 });
    assert.deepEqual(data.counts, { skipped_rows: 1 });
    assert.equal(reachImportProblem({ ...base, source: 'instagram_content', ...data }, 'instagram_content'), null);
  });

  it('orders the top posts by views, then reach, and keeps at most TOP_POSTS', async () => {
    const many = Array.from({ length: TOP_POSTS + 5 }, (_, i) => post(100 + i, { reach: i }));
    const data = instagramTables(await tables(instagramContentCsv([...many, post(500, { reach: 1 }), post(500, { reach: 9, code: 'Tie' })])), NAME);
    assert.equal(data.top.length, TOP_POSTS);
    assert.deepEqual(data.top.slice(0, 2).map((p) => p.reach), [9, 1]);
    assert.equal(data.totals.posts, TOP_POSTS + 7);
  });

  it('refuses daily figures, counts that are not whole numbers, and a file that is not the export', async () => {
    await assert.rejects(async () => instagramTables(await tables(instagramContentCsv([post(1), post(2, { lifetime: '2026-11-10' })])), NAME), refused(/row 3 .*not Toplam.*Data view Lifetime/, 'UNSUPPORTED'));
    await assert.rejects(async () => instagramTables(await tables(instagramContentCsv([post(-3)])), NAME), refused(/row 2 has a count that is not a whole number/));
    await assert.rejects(async () => instagramTables(await tables(instagramContentCsv([post(1, { reach: '1.5' })])), NAME), refused(/row 2 has a count/));
    for (const time of ['never', '13/01/2026 10:00', '11/03/2026 9:15 AM', '11/03/2026 09:15:00']) {
      await assert.rejects(async () => instagramTables(await tables(instagramContentCsv([post(1, { time })])), NAME), refused(/Yayınlanma zamanı.*MM\/DD\/YYYY HH:MM/, 'UNSUPPORTED'));
    }
    await assert.rejects(async () => instagramTables(await tables(instagramContentCsv([])), NAME), refused(/no post\. Choose a longer date range/, 'EMPTY'));
    const short = `${instagramContentCsv([post(1)])}9,1,example_account,Example Account,"",0,11/03/2026 09:15,https://www.instagram.com/p/Short/,"IG Reels",""\r\n`;
    await assert.rejects(async () => instagramTables(await tables(short), NAME), refused(/row 3 has fewer values than the header has columns/, 'MALFORMED'));
    await assert.rejects(async () => instagramTables(await tables(xContentCsv()), NAME), refused(/not Meta Business Suite's Instagram content export.*Turkish.*Export data/, 'UNSUPPORTED'));
    await assert.rejects(async () => instagramTables(await tables(csv(INSTAGRAM_CONTENT_HEADER.filter((h) => h !== 'Erişim'), [])), NAME), refused(/lacks columns.*reach/));
    // Meta's summary of content formats: UTF-16 with a byte order mark and a line "sep=,".
    const formats = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('sep=,\r\n"Biçim","Sayı"\r\n"Gönderiler","12"\r\n', 'utf16le')]);
    await assert.rejects(async () => instagramTables(await tables(formats), 'Başlıca içerik formatları.csv'), refused(/another Meta Business Suite export/, 'UNSUPPORTED'));
  });

  it('stops at the existing limits on hostile input: a caption too long for a cell, and too many rows', async () => {
    await assert.rejects(async () => tables(instagramContentCsv([post(1, { caption: 'a\n'.repeat(3000) })])), refused(/longer than 4096 characters/, 'LIMIT'));
    const rows = Array.from({ length: 50_001 }, (_, i) => post(i));
    await assert.rejects(async () => tables(instagramContentCsv(rows)), refused(/more than 50000 rows/, 'LIMIT'));
    const long = instagramTables(await tables(instagramContentCsv([post(1, { caption: `"${'ş'.repeat(2200)}"\n,,,` })])), NAME);
    assert.ok(!JSON.stringify(long).includes('ş'));
  });
});

describe('reachImportProblem with instagram_content', () => {
  it('refuses a stored file the plugin would not write', async () => {
    const ig = { ...base, source: /** @type {const} */ ('instagram_content'), ...instagramTables(await tables(instagramContentCsv(INSTAGRAM_POSTS)), NAME) };
    /** @type {[unknown, RegExp][]} */
    const bad = [
      [{ ...ig, extra: 1 }, /fields the plugin does not write/],
      [{ ...ig, by_type: { ...ig.by_type, reel: { ...ig.by_type.reel, views: 1 } } }, /by_type does not add up/],
      [{ ...ig, by_type: { ...ig.by_type, story: { posts: 0, views: 0, reach: 0 } } }, /by_type is not valid/],
      [{ ...ig, totals: { ...ig.totals, posts: 0 } }, /totals is not valid/],
      [{ ...ig, top: [...ig.top].reverse() }, /not in order/],
      [{ ...ig, top: [{ ...ig.top[0], url: 'https://evil.example/p/x/' }] }, /top has an entry/],
      [{ ...ig, top: [{ ...ig.top[0], type: 'story' }] }, /top has an entry/],
      [{ ...ig, top: [{ ...ig.top[0], caption: 'hello' }] }, /top has an entry/],
      [{ ...ig, top: [{ ...ig.top[0], date: '2026-12-25' }] }, /top has an entry/],
      [{ ...ig, period: { ...ig.period, from: 'user' } }, /period is not valid/],
    ];
    for (const [value, message] of bad) assert.match(String(reachImportProblem(value, 'instagram_content')), message);
  });
});
