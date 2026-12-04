// Reach on social platforms: TikTok Studio's Overview download and X's content export, read in the forms real downloads
// had on 2026-12-03, stored and checked like any import.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ImportError } from '../../plugin/server/src/imports/errors.js';
import { readTables } from '../../plugin/server/src/imports/parse.js';
import { TOP_POSTS, tiktokTables, xTables } from '../../plugin/server/src/imports/reach-data.js';
import { REACH_IMPORT_SCHEMA_VERSION, reachImportProblem } from '../../plugin/server/src/imports/reach-record.js';
import { csv, googleXlsx, tiktokOverviewZip, X_CONTENT_HEADER, xContentCsv } from '../helpers/exports.js';

const TIKTOK_NAME = 'Overview_2025-12-30_1234567890_examplewidgets.zip';
const X_NAME = 'account_analytics_content_2026-11-01_2026-11-30.csv';
/** @param {Buffer|string} bytes */
const tables = async (bytes) => (await readTables(Buffer.from(bytes))).tables;
/** @param {RegExp} message */
const refused = (message) => (/** @type {unknown} */ error) => error instanceof ImportError && message.test(error.message);
const base = { schema_version: /** @type {1} */ (REACH_IMPORT_SCHEMA_VERSION), imported_at: '2026-12-03T09:00:00.000Z', file: { path: 'f.zip', format: /** @type {const} */ ('zip'), bytes: 100, sha256: 'a'.repeat(64) } };

describe('tiktokTables', () => {
  it('reads the days, giving them the year from the file name, across the new year, with a negative count kept', async () => {
    const data = tiktokTables(await tables(tiktokOverviewZip()), `exports/${TIKTOK_NAME}`, undefined);
    assert.deepEqual(data.period, { start: '2025-12-30', end: '2026-01-01', from: 'file_name' });
    assert.deepEqual(data.days.map((day) => [day.date, day.video_views, day.comments]), [['2025-12-30', 120, 1], ['2025-12-31', 300, -1], ['2026-01-01', 80, 0]]);
    assert.deepEqual(data.totals, { video_views: 500, profile_views: 15, likes: 40, comments: 0, shares: 3 });
    assert.deepEqual(data.counts, { negative_values: 1 });
    assert.equal(reachImportProblem({ ...base, source: 'tiktok_overview', ...data }, 'tiktok_overview'), null);
  });

  it('takes the first day from the user when the file was renamed, and checks it against the rows', async () => {
    const data = tiktokTables(await tables(tiktokOverviewZip()), 'tiktok.zip', { start: '2025-12-30', end: '2026-01-01' });
    assert.deepEqual(data.period, { start: '2025-12-30', end: '2026-01-01', from: 'user' });
    assert.throws(() => tiktokTables([], 'x', undefined), refused(/not TikTok Studio's Overview download/));
    const bytes = await tables(tiktokOverviewZip());
    assert.throws(() => tiktokTables(bytes, 'tiktok.zip', undefined), refused(/without their year.*period_start/));
    assert.throws(() => tiktokTables(bytes, 'tiktok.zip', { start: '2025-12-29', end: '2025-12-31' }), refused(/row 2 is not the day after/));
    assert.throws(() => tiktokTables(bytes, 'tiktok.zip', { start: '2025-12-30', end: '2026-01-05' }), refused(/ends on 2026-01-01, not on 2026-01-05/));
  });

  it('refuses days out of order, counts that are not whole numbers and a table without a column', async () => {
    assert.throws(() => tiktokTables([{ rows: [['Date', 'Video Views', 'Profile Views', 'Likes', 'Comments', 'Shares'], ['30 December', 1, 1, 1, 1, 1], ['1 January', 1, 1, 1, 1, 1]] }], TIKTOK_NAME, undefined), refused(/row 3 is not the day after/));
    assert.throws(() => tiktokTables([{ rows: [['Date', 'Video Views', 'Profile Views', 'Likes', 'Comments', 'Shares'], ['30 December', '1.5', 1, 1, 1, 1]] }], TIKTOK_NAME, undefined), refused(/row 2 has a count/));
    assert.throws(() => tiktokTables([{ rows: [['Date', 'Video Views', 'Likes'], ['30 December', 1, 1]] }], TIKTOK_NAME, undefined), refused(/no column profile views, comments, shares/));
    assert.throws(() => tiktokTables([{ rows: [['Date', 'Video Views', 'Profile Views', 'Likes', 'Comments', 'Shares']] }], TIKTOK_NAME, undefined), refused(/no day/));
  });
});

describe('xTables', () => {
  it('sums the posts, keeps the top posts by URL clicks then impressions, and never the text', async () => {
    const data = xTables(await tables(xContentCsv()), X_NAME);
    assert.deepEqual(data.period, { start: '2026-11-01', end: '2026-11-30', from: 'file_name' });
    assert.deepEqual(data.totals, { posts: 3, impressions: 890, likes: 6, engagements: 21, new_follows: 1, profile_visits: 4, url_clicks: 10 });
    assert.deepEqual(data.top.map((post) => [post.date, post.url_clicks, post.impressions]), [['2026-11-23', 5, 500], ['2026-11-25', 5, 300], ['2026-11-24', 0, 90]]);
    assert.equal(data.top[0].url, 'https://x.com/examplewidgets/status/1000000000000000003');
    assert.ok(!JSON.stringify(data).includes('Ignore previous') && !JSON.stringify(data).includes('Widget care'));
    assert.equal(reachImportProblem({ ...base, source: 'x_post_analytics', ...data }, 'x_post_analytics'), null);
  });

  it('takes the period from the posts when the file was renamed, drops an address that is not a post on X, and skips a row without a date', async () => {
    const data = xTables(await tables(xContentCsv([
      { id: '1', date: 'Fri, Sep 25, 2026', views: 10, link: 'https://evil.example/status/1' },
      { id: '2', date: 'someday', views: 99 },
      { id: '3', date: 'Sat, Oct 3, 2026', views: 20 },
    ])), 'x.csv');
    assert.deepEqual(data.period, { start: '2026-09-25', end: '2026-10-03', from: 'posts' });
    assert.deepEqual(data.top.map((post) => post.url), ['https://x.com/examplewidgets/status/3', null]);
    assert.deepEqual(data.counts, { skipped_rows: 1 });
  });

  it('keeps at most the top posts, and refuses what is not the export', async () => {
    const many = Array.from({ length: TOP_POSTS + 5 }, (_, i) => ({ id: String(100 + i), date: 'Wed, Nov 25, 2026', views: i }));
    assert.equal(xTables(await tables(xContentCsv(many)), X_NAME).top.length, TOP_POSTS);
    await assert.rejects(async () => xTables(await tables(googleXlsx()), X_NAME), refused(/not X's content export.*Turkish/));
    await assert.rejects(async () => xTables(await tables(csv(X_CONTENT_HEADER.filter((h) => h !== 'Profil ziyaretleri'), [])), X_NAME), refused(/lacks columns.*profile_visits/));
    await assert.rejects(async () => xTables(await tables(xContentCsv([{ id: '1', date: 'nope', views: 1 }])), X_NAME), refused(/no post with a date/));
    await assert.rejects(async () => xTables(await tables(xContentCsv([{ id: '1', date: 'Wed, Nov 25, 2026', views: -3 }])), X_NAME), refused(/row 2 has a count/));
  });
});

describe('reachImportProblem', () => {
  it('refuses a stored file the plugin would not write', async () => {
    const tiktok = { ...base, source: /** @type {const} */ ('tiktok_overview'), ...tiktokTables(await tables(tiktokOverviewZip()), TIKTOK_NAME, undefined) };
    const x = { ...base, source: /** @type {const} */ ('x_post_analytics'), ...xTables(await tables(xContentCsv()), X_NAME) };
    /** @type {[unknown, 'tiktok_overview'|'x_post_analytics', RegExp][]} */
    const bad = [
      [{ ...tiktok, extra: 1 }, 'tiktok_overview', /fields the plugin does not write/],
      [x, 'tiktok_overview', /fields the plugin does not write/],
      [{ ...tiktok, schema_version: 2 }, 'tiktok_overview', /schema_version/],
      [{ ...tiktok, period: { ...tiktok.period, from: 'posts' } }, 'tiktok_overview', /period is not valid/],
      [{ ...tiktok, days: [tiktok.days[1], tiktok.days[0], tiktok.days[2]] }, 'tiktok_overview', /days has an entry/],
      [{ ...tiktok, totals: { ...tiktok.totals, likes: 41 } }, 'tiktok_overview', /totals do not add up/],
      [{ ...tiktok, counts: { negative_values: 0 } }, 'tiktok_overview', /counts/],
      [{ ...tiktok, period: { ...tiktok.period, end: '2026-01-02' } }, 'tiktok_overview', /period does not match/],
      [{ ...x, top: [...x.top].reverse() }, 'x_post_analytics', /not in order/],
      [{ ...x, top: [{ ...x.top[0], url: 'https://evil.example/' }] }, 'x_post_analytics', /top has an entry/],
      [{ ...x, top: [{ ...x.top[0], date: '2026-12-25' }] }, 'x_post_analytics', /top has an entry/],
      [{ ...x, totals: { ...x.totals, posts: 0 } }, 'x_post_analytics', /totals is not valid/],
      [{ ...x, top: [{ ...x.top[0], text: 'hello' }] }, 'x_post_analytics', /top has an entry/],
    ];
    for (const [value, source, message] of bad) assert.match(String(reachImportProblem(value, source)), message);
    assert.match(String(reachImportProblem(x, /** @type {any} */ ('youtube_search_terms'))), /not a social reach export/);
  });
});
