// Every kind of stored import: what the store writes and reads back, and the damaged files it refuses.
// A `.seekwide/` folder can arrive with a repository, so each damaged file here is one someone could plant.
// The page exports, and more damaged site-wide imports, are in imports.test.js.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { inspect } from 'node:util';
import { TABLE_LIMITS } from '../../plugin/server/src/imports/csv.js';
import { LOGGED_BOTS } from '../../plugin/server/src/logs/bots.js';
import { LOG_MAX_BYTES } from '../../plugin/server/src/logs/read.js';
import * as store from '../../plugin/server/src/store/imports.js';

const URL_A = 'https://a.example/';
const URL_B = 'https://a.example/b';
const AT = '2026-11-13T10:00:00.000Z';
const FILE = { path: 'report.csv', format: 'csv', bytes: 10, sha256: 'a'.repeat(64) };
const PERIOD = { start: '2026-01-01', end: '2026-01-02' };
const NO_DATES = { start: null, end: null };
const TABLES = { tables: 1, other_tables: 0 };
const ROWS = { skipped_rows: 0, merged_rows: 0 };
const FILTER = { name: 'Country', value: '' };
/** More rows than the import keeps of any table. */
const TOO_MANY = Array(TABLE_LIMITS.maxRows + 1).fill(null);

/** @param {string} source @param {object} rest */
const record = (source, rest) => ({ schema_version: 1, source, imported_at: AT, file: FILE, ...rest });

const LINK = { url: URL_B, last_crawled: '2026-01-02' };
const AI_DAY = { date: '2026-01-01', citations: 3, cited_pages: 2 };

/** Two reviews of 1 star and one of 2 stars, so that counting either of them twice is noticed. One of the three has a reply. */
const MONTH = { month: '2026-01', reviews: 7, stars: [2, 1, 0, 0, 4], replied: 1 };
const REVIEW = { submitted: '2026-01-03', stars: 1, language: 'en', version_code: '12', link: 'https://play.google.com/console/x' };
/** A review of the same day and stars, of which the export says nothing else. */
const BARE = { submitted: '2026-01-03', stars: 1, language: null, version_code: null, link: null };
const APP = { package: 'com.a.b', months: [MONTH], unanswered_total: 2, unanswered: [REVIEW, BARE] };
/** @param {object} change */
const app = (change) => ({ apps: [{ ...APP, ...change }] });
/** @param {object} change */
const review = (change) => app({ unanswered: [{ ...REVIEW, ...change }, BARE] });

const X_POST = { date: '2026-01-01', url: 'https://x.com/a/status/1', impressions: 3, engagements: 2, url_clicks: 1, profile_visits: 1 };
const X_LATER = { ...X_POST, date: '2026-01-02', url: 'https://twitter.com/a/status/2' };
const X_NO_LINK = { ...X_LATER, url: null };
const IG_FIGURES = { views: 3, reach: 3, likes: 1, comments: 1, shares: 1, saves: 1, follows: 1 };
const IG_POST = { date: '2026-01-02', url: 'https://www.instagram.com/p/a/', type: 'reel', ...IG_FIGURES };
const IG_TYPE = { posts: 1, views: 3, reach: 3 };
const IG_NONE = { posts: 0, views: 0, reach: 0 };
const IG_TYPES = { reel: IG_TYPE, loop: IG_NONE, image: IG_TYPE, other: IG_NONE };
const DAY = { date: '2026-01-01', video_views: 5, profile_views: 1, likes: 1, comments: 1, shares: 1 };
const DAY_TOTALS = { video_views: 4, profile_views: 2, likes: 2, comments: 2, shares: 2 };

/** A day in the log of a server whose clock was wrong. The other imports know no day before 2000. */
const WRONG_CLOCK = '1999-12-31';
const BOT = {
  token: LOGGED_BOTS[0].token, requests: 4, robots_txt: 1, statuses: { '2xx': 3, '3xx': 1, '4xx': 0, '5xx': 0, '1xx': 0 },
  first_seen: WRONG_CLOCK, last_seen: '2026-01-02', paths: 2, paths_capped: false, top_paths: [{ path: '/', requests: 3 }, { path: '/b', requests: 1 }],
};
const BOT_2 = { ...BOT, token: LOGGED_BOTS[1].token };
const LOG_FILE = { path: 'a.log', bytes: 5, gzip: false };
const LINES = { lines: 20, unparsed: 1, without_agent: 1, ai_requests: 8, truncated: false };
const LOG = { schema_version: 1, source: 'server_logs', imported_at: AT, files: [LOG_FILE], period: { ...PERIOD, start: WRONG_CLOCK }, counts: LINES, bots_verified: '2026-01-01', bots: [BOT, BOT_2] };
/** @param {object} change */
const bot = (change) => ({ bots: [{ ...BOT, ...change }, BOT_2] });

const TERM = { platform: 'tiktok', term: 'a', views: 5, share: 20 };
const TREND = { kind: 'rising', imported_at: AT, file: FILE, period: PERIOD, geo: 'TR', rows: [{ query: 'a', interest: 100, change: 'breakout' }], counts: { ...ROWS, beyond_limit: 0 } };

/**
 * Per kind its save and load, a valid record, and changes to it with the problem the store must name.
 * @type {{save: keyof typeof store, load: keyof typeof store, valid: Record<string, any>, damaged: [Record<string, any>, string][]}[]}
 */
const KINDS = [
  {
    save: 'saveSearchImport', load: 'loadSearchImport',
    valid: { ...record('bing_webmaster_tools', { period: { ...PERIOD, from: 'user' }, pages: [{ url: URL_A, clicks: 2, impressions: 9, position: 2 }], dates: [], filters: [FILTER], totals: { clicks: 2, impressions: 9, position: 2, from: 'pages' }, counts: { ...TABLES, skipped_pages: 0, merged_pages: 0 }, queries: [] }), schema_version: 2 },
    damaged: [
      [{ period: { ...PERIOD, from: 'posts' } }, 'period is not a valid range of dates'],
      [{ period: { ...PERIOD, from: 'user', note: 'x' } }, 'period is not a valid range of dates'],
      [{ filters: Array(21).fill(FILTER) }, 'filters is not a list of short texts'],
      [{ counts: TABLES }, 'counts does not hold valid numbers'],
      [{ schema_version: 9 }, 'schema_version is not one this version reads'],
      [{ pages: [{ url: URL_A, clicks: 2, impressions: 9, position: 0 }] }, 'pages has a row without valid numbers'],
      [{ pages: 'text' }, 'pages is not a list of rows'],
      [{ file: { ...FILE, sha256: ['a'.repeat(64)] } }, 'file is not a valid description of the imported file'],
      [{ file: { ...FILE, sha256: { toString: 1 } } }, 'file is not a valid description of the imported file'],
    ],
  },
  {
    save: 'saveLogImport', load: 'loadLogImport',
    valid: LOG,
    damaged: [
      [{ schema_version: 2 }, 'schema_version is not one this version reads'],
      [{ source: 'google_search_console' }, 'source does not match the file name'],
      [{ imported_at: null }, 'imported_at is not a date'],
      [{ files: [] }, 'files is not a valid list of the files read'],
      [{ files: [{ ...LOG_FILE, path: '' }] }, 'files is not a valid list of the files read'],
      [{ files: [{ ...LOG_FILE, bytes: 0 }] }, 'files is not a valid list of the files read'],
      [{ files: [{ ...LOG_FILE, bytes: 1.5 }] }, 'files is not a valid list of the files read'],
      [{ files: [{ ...LOG_FILE, bytes: LOG_MAX_BYTES + 1 }] }, 'files is not a valid list of the files read'],
      [{ files: [{ ...LOG_FILE, gzip: 'no' }] }, 'files is not a valid list of the files read'],
      [{ files: [{ ...LOG_FILE, note: 'x' }] }, 'files is not a valid list of the files read'],
      [{ period: NO_DATES }, 'period is not a valid range of days'],
      [{ counts: { ...LINES, truncated: 0 } }, 'counts does not hold valid numbers'],
      [{ counts: { ...LINES, lines: 9 } }, 'counts do not agree'],
      [{ bots_verified: null }, 'bots_verified is not a date'],
      [{ bots_verified: '2026-13-01' }, 'bots_verified is not a date'],
      [{ bots_verified: '2026-02-30' }, 'bots_verified is not a date'],
      [{ bots_verified: '+010000-01-01' }, 'bots_verified is not a date'],
      [{ period: { ...PERIOD, end: '2026-01-32' } }, 'period is not a valid range of days'],
      [{ bots: null }, 'bots is not a list of crawlers'],
      [{ bots: [BOT_2, BOT] }, 'bots are not in the data file\'s order or name a crawler twice'],
      [{ period: null }, 'period does not match the lines read'],
      [bot({ note: 'x' }), 'bots has a crawler with fields the plugin does not write'],
      [bot({ token: 'NoSuchBot' }), 'bots names a crawler the data file does not have'],
      [bot({ requests: 0 }), 'bots has a crawler without valid counts'],
      [bot({ statuses: { ...BOT.statuses, '2xx': -1 } }), 'bots has a crawler without valid status counts'],
      [bot({ robots_txt: 5 }), 'bots has a crawler whose counts do not agree'],
      [bot({ first_seen: '2026-01-03' }), 'bots has a crawler without valid days'],
      [bot({ last_seen: '2026-00-10' }), 'bots has a crawler without valid days'],
      [bot({ paths: 1 }), 'bots has a crawler with too many paths'],
      [bot({ top_paths: [{ path: '', requests: 1 }] }), 'bots has a crawler with a path that is not valid'],
      [bot({ top_paths: [{ path: '/a\u202eb', requests: 1 }] }), 'bots has a crawler with a path that is not valid'],
      [bot({ top_paths: [{ path: 'b', requests: 1 }] }), 'bots has a crawler with a path that is not valid'],
      [bot({ top_paths: [{ path: '/b', requests: 0 }] }), 'bots has a crawler with a path that is not valid'],
      [bot({ top_paths: [{ path: '/b', requests: 1.5 }] }), 'bots has a crawler with a path that is not valid'],
      [bot({ top_paths: [{ path: '/b', requests: 1, note: 'x' }] }), 'bots has a crawler with a path that is not valid'],
      [bot({ top_paths: [...BOT.top_paths].reverse() }), 'bots has a crawler with a path that is not valid'],
    ],
  },
  {
    save: 'saveAiImport', load: 'loadAiImport',
    valid: record('bing_ai_performance', { period: { ...PERIOD, from: 'file' }, dates: [AI_DAY, { date: '2026-01-02', citations: 0, cited_pages: 0 }], pages: [], filters: [], totals: { citations: 3, peak_cited_pages: 2, days_cited: 1 }, counts: { ...TABLES, skipped_pages: 0 } }),
    damaged: [
      [{ dates: null }, 'dates is not a list of days'],
      [{ dates: [] }, 'dates is not a list of days'],
      [{ dates: TOO_MANY }, 'dates is not a list of days'],
      [{ dates: [{ ...AI_DAY, date: null }] }, 'dates has a row that is not valid, unique and in order'],
      [{ dates: [{ ...AI_DAY, date: '2026-01-32' }] }, 'dates has a row that is not valid, unique and in order'],
      [{ dates: [AI_DAY, AI_DAY] }, 'dates has a row that is not valid, unique and in order'],
      [{ dates: [{ ...AI_DAY, cited_pages: -1 }] }, 'dates has a row that is not valid, unique and in order'],
      [{ dates: [{ ...AI_DAY, note: 'x' }] }, 'dates has a row that is not valid, unique and in order'],
      [{ dates: [{ ...AI_DAY, citations: 1 }] }, 'dates has more cited pages than citations'],
      [{ period: null }, 'period does not match the dates'],
      [{ period: { ...PERIOD, from: 'user' } }, 'period does not match the dates'],
      [{ period: { ...PERIOD, start: '2025-12-31', from: 'file' } }, 'period does not match the dates'],
      [{ pages: [{ url: URL_A, citations: 1 }] }, 'pages is not a list of pages'],
      [{ filters: [{ name: 'a', value: 'b' }] }, 'filters is not a list of short texts'],
      [{ totals: { citations: 3, peak_cited_pages: 2, days_cited: 2 } }, 'totals do not match the dates'],
      [{ totals: { citations: 3, peak_cited_pages: 2, days_cited: 1, note: 'x' } }, 'totals do not match the dates'],
      [{ counts: { ...TABLES, skipped_pages: null } }, 'counts does not hold valid numbers'],
    ],
  },
  {
    save: 'saveAiImport', load: 'loadAiImport',
    valid: record('bing_ai_pages', { period: null, dates: [], pages: [{ url: URL_A, citations: 4 }, { url: URL_B, citations: 0 }], filters: [], totals: { citations: 4, pages_cited: 1 }, counts: { ...TABLES, skipped_pages: 0 } }),
    damaged: [
      [{ dates: [AI_DAY] }, 'dates is not a list of days'],
      [{ period: { ...NO_DATES, from: 'user' } }, 'period is not a valid range of dates'],
      [{ period: { ...PERIOD, from: 'file' } }, 'period is not a valid range of dates'],
      [{ period: { ...PERIOD, from: 'user', note: 'x' } }, 'period is not a valid range of dates'],
      [{ pages: null }, 'pages is not a list of pages'],
      [{ pages: [] }, 'pages is not a list of pages'],
      [{ pages: TOO_MANY }, 'pages is not a list of pages'],
      [{ pages: [{ url: 'https://A.example', citations: 4 }] }, 'pages has a row whose address is not a normalized http(s) URL or whose citations are not a count'],
      [{ pages: [{ url: URL_A, citations: -1 }] }, 'pages has a row whose address is not a normalized http(s) URL or whose citations are not a count'],
      [{ pages: [{ url: URL_A, citations: 4, note: 'x' }] }, 'pages has a row whose address is not a normalized http(s) URL or whose citations are not a count'],
      [{ pages: [{ url: URL_A, citations: 4 }, { url: URL_A, citations: 4 }] }, 'pages are not in order or name an address twice'],
      [{ totals: { citations: 5, pages_cited: 1 } }, 'totals do not match the pages'],
    ],
  },
  {
    save: 'saveLinkImport', load: 'loadLinkImport',
    valid: record('google_search_console_links', { targets: [{ url: URL_A, links: 4, sites: 2 }, { url: URL_B, links: 4, sites: 1 }], linking: [], counts: { ...TABLES, ...ROWS } }),
    damaged: [
      [{ targets: null }, 'targets is not a list of pages'],
      [{ targets: TOO_MANY }, 'targets is not a list of pages'],
      [{ targets: [{ url: URL_A, links: 1, sites: 2 }] }, 'targets has a row whose address is not a normalized http(s) URL or whose counts are not valid'],
      [{ targets: [{ url: URL_B, links: 4, sites: 1 }, { url: URL_A, links: 4, sites: 2 }] }, 'targets are not in order or name an address twice'],
      [{ targets: [{ url: URL_A, links: 1, sites: 2 }], linking: null }, 'targets has a row whose address is not a normalized http(s) URL or whose counts are not valid'],
      [{ linking: [{ url: URL_A, last_crawled: '2026-01-01' }] }, 'linking is not a list of pages'],
      [{ counts: { ...TABLES, skipped_rows: 0, merged_rows: -1 } }, 'counts does not hold valid numbers'],
    ],
  },
  {
    save: 'saveLinkImport', load: 'loadLinkImport',
    valid: record('google_search_console_latest_links', { targets: [], linking: [{ url: URL_A, last_crawled: '2026-01-02' }, LINK, { url: `${URL_A}a`, last_crawled: '2026-01-01' }], counts: { ...TABLES, ...ROWS } }),
    damaged: [
      [{ linking: TOO_MANY }, 'linking is not a list of pages'],
      [{ linking: [{ url: URL_A, last_crawled: null }] }, 'linking has a row whose address is not a normalized http(s) URL or whose date is not valid'],
      [{ linking: [{ ...LINK, url: 'https://A.example' }] }, 'linking has a row whose address is not a normalized http(s) URL or whose date is not valid'],
      [{ linking: [{ ...LINK, note: 'x' }] }, 'linking has a row whose address is not a normalized http(s) URL or whose date is not valid'],
      [{ linking: [{ url: URL_A, last_crawled: '2026-01-01' }, LINK] }, 'linking is not in order or names an address twice'],
      [{ linking: [LINK, LINK] }, 'linking is not in order or names an address twice'],
    ],
  },
  {
    save: 'saveReviewImport', load: 'loadReviewImport',
    valid: record('google_play_reviews', { apps: [APP], counts: { ...TABLES, reviews: 7, duplicates: 0, skipped_rows: 0 } }),
    damaged: [
      [{ schema_version: 2 }, 'schema_version is not one this version reads'],
      [{ apps: [] }, 'apps is not a list of apps'],
      [{ apps: [APP, APP] }, 'apps are not in order or name a package twice'],
      [app({ note: 'x' }), 'apps has an entry with fields the plugin does not write'],
      [app({ package: 'nodots' }), 'apps has a package name that is not valid'],
      [app({ package: ['com.a.b'] }), 'apps has a package name that is not valid'],
      [app({ package: `com.${'a'.repeat(150)}` }), 'apps has a package name that is not valid'],
      [app({ months: [] }), 'apps has an entry without months'],
      [app({ months: [MONTH, MONTH] }), 'months are not valid or not in order'],
      [app({ months: [{ ...MONTH, month: '2026-13' }] }), 'months are not valid or not in order'],
      [app({ months: [{ ...MONTH, note: 'x' }] }), 'months are not valid or not in order'],
      [app({ months: [{ ...MONTH, stars: [7] }] }), 'months has counts that are not valid'],
      [app({ months: [{ ...MONTH, replied: 8 }] }), 'months has counts that do not add up'],
      [app({ months: [{ month: '2025-12', reviews: 0, stars: [0, 0, 0, 0, 0], replied: 0 }, MONTH] }), 'months has counts that do not add up'],
      [app({ unanswered_total: 4 }), 'unanswered_total is not valid'],
      [app({ unanswered_total: -1 }), 'unanswered_total is not valid'],
      [app({ unanswered: null }), 'unanswered is not a list of the kept reviews'],
      [app({ unanswered: [REVIEW] }), 'unanswered is not a list of the kept reviews'],
      [app({ unanswered_total: 3 }), 'unanswered is not a list of the kept reviews'],
      [app({ unanswered: [{ ...REVIEW, submitted: '2026-01-02' }, REVIEW] }), 'unanswered is not in order'],
      [app({ unanswered: [{ ...REVIEW, stars: 2 }, REVIEW] }), 'unanswered is not in order'],
      [review({ note: 'x' }), 'unanswered has a review with fields the plugin does not write'],
      [review({ submitted: null }), 'unanswered has a review whose day or stars are not valid'],
      [review({ stars: 3 }), 'unanswered has a review whose day or stars are not valid'],
      [review({ submitted: '2026-02-03' }), 'unanswered has a review in a month the import does not have'],
      [review({ language: 'not a language' }), 'unanswered has a language that is not valid'],
      [review({ language: ['en'] }), 'unanswered has a language that is not valid'],
      [review({ version_code: 12 }), 'unanswered has a version code that is not valid'],
      [review({ version_code: 'v1' }), 'unanswered has a version code that is not valid'],
      [review({ link: 'https://evil.example/' }), 'unanswered has a link that is not a Play Console address'],
      [review({ link: `https://play.google.com/${'x'.repeat(500)}` }), 'unanswered has a link that is not a Play Console address'],
      [review({ link: 'no address' }), 'unanswered has a link that is not a Play Console address'],
      [review({ link: 5 }), 'unanswered has a link that is not a Play Console address'],
      [{ counts: { ...TABLES, reviews: 7, duplicates: 0 } }, 'counts does not hold valid numbers'],
      [{ counts: { ...TABLES, reviews: 8, duplicates: 0, skipped_rows: 0 } }, 'counts does not match the apps'],
      [{ counts: { tables: 1, other_tables: 1, reviews: 7, duplicates: 0, skipped_rows: 0 } }, 'counts does not match the apps'],
    ],
  },
  {
    save: 'saveYoutubeImport', load: 'loadYoutubeImport',
    valid: record('youtube_search_terms', { period: PERIOD, total: { views: 9, watch_hours: 1.5 }, rows: [{ name: 'a', views: 5, watch_hours: 1 }, { name: 'b', views: 5, watch_hours: null }], truncated_at: 500, counts: { ...TABLES, ...ROWS } }),
    damaged: [
      [{ file: { ...FILE, path: ' report.csv' } }, 'file is not a valid description of the imported file'],
      [{ period: NO_DATES }, 'period is not valid'],
      [{ total: { views: 9, watch_hours: -1 } }, 'total is not valid'],
      [{ rows: [] }, 'rows is not a list'],
      [{ rows: [{ name: ' a', views: 5, watch_hours: 1 }] }, 'rows has an entry that is not valid'],
      [{ rows: [{ name: 'a', views: -1, watch_hours: 1 }] }, 'rows has an entry that is not valid'],
      [{ rows: [{ name: 'a', views: 5, watch_hours: '1' }] }, 'rows has an entry that is not valid'],
      [{ rows: [{ name: 'a', views: 5, watch_hours: 1, note: 'x' }] }, 'rows has an entry that is not valid'],
      [{ rows: [{ name: 'a', views: 5, watch_hours: 1 }, { name: 'a', views: 4, watch_hours: 1 }] }, 'rows names an entry twice'],
      [{ rows: [{ name: 'b', views: 5, watch_hours: 1 }, { name: 'a', views: 5, watch_hours: 1 }] }, 'rows are not in order'],
      [{ truncated_at: 0 }, 'truncated_at is not valid'],
      [{ counts: { tables: 1, other_tables: 1, ...ROWS } }, 'counts does not hold valid numbers'],
      [{ counts: { ...TABLES, skipped_rows: 0 } }, 'counts does not hold valid numbers'],
    ],
  },
  {
    save: 'saveSocialImport', load: 'loadSocialImport',
    valid: record('social_search_terms', { file: { ...FILE, path: 'report.xlsx', format: 'xlsx' }, period: null, rows: [TERM, { ...TERM, term: 'b' }, { ...TERM, term: 'c', views: null }, { ...TERM, platform: 'x' }], counts: ROWS }),
    damaged: [
      [{ file: { ...FILE, path: 'report.csv ' } }, 'file is not a valid description of the imported file'],
      [{ period: NO_DATES }, 'period is not valid'],
      [{ rows: null }, 'rows is not a list'],
      [{ rows: [{ ...TERM, share: 101 }] }, 'rows has an entry that is not valid'],
      [{ rows: [{ ...TERM, note: 'x' }] }, 'rows has an entry that is not valid'],
      [{ rows: [TERM, { ...TERM, term: 'A' }] }, 'rows names a term twice'],
      [{ rows: [{ ...TERM, term: 'b' }, TERM] }, 'rows are not in order'],
      [{ rows: [{ ...TERM, term: 'c', views: null }, TERM] }, 'rows are not in order'],
      [{ counts: { skipped_rows: 0 } }, 'counts does not hold valid numbers'],
    ],
  },
  {
    save: 'saveReachImport', load: 'loadReachImport',
    // The longest path that is stored: 300 characters.
    valid: record('tiktok_overview', { file: { ...FILE, path: `${'folder/'.repeat(41)}Overview1.csv` }, period: { ...PERIOD, from: 'user' }, days: [DAY, { ...DAY, date: '2026-01-02', video_views: -1 }], totals: DAY_TOTALS, counts: { negative_values: 1 } }),
    damaged: [
      [{ period: { ...PERIOD, from: 'posts' } }, 'period is not valid'],
      [{ period: { ...PERIOD, start: '2026-01-03', from: 'user' } }, 'period is not valid'],
      [{ period: { ...PERIOD, from: 'user', note: 'x' } }, 'period is not valid'],
      [{ days: null }, 'days is not a list'],
      [{ days: [DAY, DAY] }, 'days has an entry that is not valid'],
      [{ days: [{ ...DAY, likes: 1.5 }] }, 'days has an entry that is not valid'],
      [{ days: [{ ...DAY, note: 'x' }] }, 'days has an entry that is not valid'],
      [{ days: [DAY] }, 'period does not match the days'],
      [{ totals: { ...DAY_TOTALS, video_views: 5 } }, 'totals do not add up'],
      [{ totals: { ...DAY_TOTALS, note: 'x' } }, 'totals do not add up'],
      [{ counts: { negative_values: 0 } }, 'counts does not hold valid numbers'],
      [{ counts: { negative_values: 1, note: 'x' } }, 'counts does not hold valid numbers'],
    ],
  },
  {
    save: 'saveReachImport', load: 'loadReachImport',
    // Posts of equal figures: the oldest first, then by address, and two without a link may be alike.
    valid: record('x_post_analytics', { period: { ...PERIOD, from: 'posts' }, totals: { posts: 4, impressions: 9, likes: 9, engagements: 9, new_follows: 9, profile_visits: 9, url_clicks: 9 }, top: [X_POST, X_LATER, X_NO_LINK, X_NO_LINK], counts: { skipped_rows: 0 } }),
    damaged: [
      [{ file: { ...FILE, path: 'a\u0007.csv' } }, 'file is not a valid description of the imported file'],
      [{ file: { ...FILE, path: '' } }, 'file is not a valid description of the imported file'],
      [{ file: { ...FILE, path: 'a'.repeat(301) } }, 'file is not a valid description of the imported file'],
      [{ file: { ...FILE, path: null } }, 'file is not a valid description of the imported file'],
      [{ totals: null }, 'totals is not valid'],
      [{ top: [] }, 'top is not a list'],
      [{ top: [{ ...X_POST, url: 'https://evil.example/' }] }, 'top has an entry that is not valid'],
      [{ top: [{ ...X_POST, url: [X_POST.url] }] }, 'top has an entry that is not valid'],
      [{ top: [{ ...X_POST, engagements: -1 }] }, 'top has an entry that is not valid'],
      [{ top: [{ ...X_POST, impressions: 10 }] }, 'top has an entry that is not valid'],
      [{ top: [{ ...X_POST, date: '2026-01-01x' }] }, 'top has an entry that is not valid'],
      [{ top: [{ ...X_POST, date: '2025-12-31' }] }, 'top has an entry that is not valid'],
      [{ top: [{ ...X_POST, date: '2026-01-03' }] }, 'top has an entry that is not valid'],
      [{ top: [X_LATER, X_POST] }, 'top is not in order'],
      [{ top: [{ ...X_POST, url: 'https://x.com/a/status/2' }, X_POST] }, 'top is not in order'],
      [{ top: [X_POST, { ...X_LATER, impressions: 4 }] }, 'top is not in order'],
      [{ top: [{ ...X_POST, impressions: 5 }, { ...X_LATER, url_clicks: 2 }] }, 'top is not in order'],
      [{ counts: { skipped_rows: -1 } }, 'counts does not hold valid numbers'],
    ],
  },
  {
    save: 'saveReachImport', load: 'loadReachImport',
    valid: record('instagram_content', { period: { ...PERIOD, from: 'posts' }, totals: { ...IG_FIGURES, posts: 2, views: 6, reach: 6 }, by_type: IG_TYPES, top: [IG_POST, { ...IG_POST, url: 'https://www.instagram.com/p/b/', type: 'image' }], counts: { skipped_rows: 0 } }),
    damaged: [
      [{ totals: { ...IG_FIGURES, posts: 0 } }, 'totals is not valid'],
      [{ by_type: { reel: IG_TYPE } }, 'by_type is not valid'],
      [{ by_type: { ...IG_TYPES, other: { ...IG_NONE, reach: null } } }, 'by_type is not valid'],
      [{ by_type: { ...IG_TYPES, other: { ...IG_NONE, note: 'x' } } }, 'by_type is not valid'],
      [{ by_type: { ...IG_TYPES, other: { ...IG_NONE, posts: 1, reach: null } } }, 'by_type does not add up to the totals'],
      [{ top: [{ ...IG_POST, type: 'story' }] }, 'top has an entry that is not valid'],
      [{ top: [IG_POST, { ...IG_POST, reach: 4 }] }, 'top is not in order'],
      [{ top: [{ ...IG_POST, reach: 4 }, { ...IG_POST, views: 4 }] }, 'top is not in order'],
    ],
  },
  {
    save: 'saveKeywordImport', load: 'loadKeywordImport',
    valid: record('bing_keyword_research', { period: PERIOD, keywords: [{ keyword: 'a', impressions: 5, trend: [1, 2] }], counts: { ...ROWS, beyond_limit: 0 } }),
    damaged: [
      [{ file: { ...FILE, path: '' } }, 'file is not a valid description of the imported file'],
      [{ period: NO_DATES }, 'period is not valid'],
      [{ keywords: null }, 'keywords is not a list'],
      [{ keywords: [{ keyword: '', impressions: 5, trend: [] }] }, 'keywords has a keyword that is not a short line of text'],
    ],
  },
  {
    save: 'saveTrendsImport', load: 'loadTrendsImport',
    valid: { schema_version: 1, source: 'google_trends_related', lists: [TREND, { ...TREND, kind: 'top', rows: [{ query: 'a', interest: 100, change: 5 }] }] },
    damaged: [
      [{ source: 'server_logs' }, 'source does not match the file name'],
      [{ lists: null }, 'lists is not a list'],
      [{ lists: [{ ...TREND, file: { ...FILE, path: 'folder/report.csv' } }] }, 'lists[0] has a file that is not a valid description of the imported file'],
      [{ lists: [{ ...TREND, file: { ...FILE, path: '' } }] }, 'lists[0] has a file that is not a valid description of the imported file'],
      [{ lists: [{ ...TREND, period: NO_DATES }] }, 'lists[0] has a period that is not valid'],
      [{ lists: [{ ...TREND, rows: [{ query: '', interest: 100, change: 5 }] }] }, 'lists[0] has a query that is not a short line of text'],
    ],
  },
];

/** @type {string} */
let project;
before(async () => {
  project = await mkdtemp(path.join(os.tmpdir(), 'seekwide-import-kinds-'));
});
after(() => rm(project, { recursive: true, force: true }));

/** @param {string} code @param {string} message @param {string} [row]  Printed when the error is another one. */
const coded = (code, message, row) => (/** @type {any} */ error) => {
  assert.deepEqual([error?.code, error?.message], [code, message], row);
  return true;
};

describe('every kind of stored import', () => {
  for (const { save, load, valid, damaged } of KINDS) {
    const { source } = valid;
    const relative = `.seekwide/imports/${source}.json`;
    const saveIt = /** @type {(dir: string, record: any) => Promise<{relative: string}>} */ (store[save]);
    const loadIt = /** @type {(dir: string, source: string) => Promise<unknown>} */ (/** @type {unknown} */ (store[load]));
    const log = source === 'server_logs';

    it(`${source}: is written as one line of JSON and read back as saved`, async () => {
      assert.equal(await loadIt(project, source), null);
      assert.equal((await saveIt(project, valid)).relative, relative);
      assert.equal(await readFile(path.join(project, relative), 'utf8'), `${JSON.stringify(valid)}\n`);
      assert.deepEqual(await loadIt(project, source), valid);
    });

    it(`${source}: a damaged record is neither saved nor read, and the problem is named`, async () => {
      await mkdir(path.join(project, '.seekwide', 'imports'), { recursive: true });
      for (const [change, problem] of damaged) {
        const value = { ...valid, ...change };
        const row = inspect(change, { depth: null, maxArrayLength: 5, maxStringLength: 40 });
        await assert.rejects(saveIt(project, value), coded('IMPORT_INVALID', `The ${log ? 'log import' : 'import'} could not be saved: ${problem}.`, row), row);
        await writeFile(path.join(project, relative), JSON.stringify(value));
        await assert.rejects(loadIt(project, source), coded('IMPORT_CORRUPT', `The ${log ? 'log import' : 'imported search data'} in ${relative} is damaged or was not written by Seekwide: ${problem}.`, row), row);
      }
    });
  }

  it('a file that is not JSON, or is JSON but no record, is refused as damaged, whatever its kind', async () => {
    await mkdir(path.join(project, '.seekwide', 'imports'), { recursive: true });
    for (const { load, valid } of KINDS) {
      for (const text of ['[]', 'null', '"text"', '{']) {
        await writeFile(path.join(project, '.seekwide', 'imports', `${valid.source}.json`), text);
        await assert.rejects(/** @type {any} */ (store[load])(project, valid.source), { code: 'IMPORT_CORRUPT' }, `${valid.source}: ${text}`);
      }
    }
  });

  it('a record too large to be read back is not written, with the size its kind may have', async () => {
    /** @type {[any, any, string][]} */
    const cases = [
      [store.saveLogImport, { ...LOG, toJSON: () => 'x'.repeat(store.LOG_STORE_BYTES) }, 'The log import would take more than 1 MB, the most Seekwide stores.'],
      [store.savePageImports, { schema_version: 1, pages: [], toJSON: () => 'x'.repeat(store.IMPORT_STORE_BYTES) }, 'The page imports would take more than 20 MB, the most Seekwide stores.'],
    ];
    for (const [save, value, message] of cases) {
      Object.defineProperty(value, 'toJSON', { enumerable: false });
      await assert.rejects(save(project, value), coded('IMPORT_TOO_LARGE', message));
    }
  });

  it('a log import over 1 MB is not read, although the other kinds may have 20 MB', async () => {
    const planted = await mkdtemp(path.join(os.tmpdir(), 'seekwide-import-size-'));
    try {
      await mkdir(path.join(planted, '.seekwide', 'imports'), { recursive: true });
      await writeFile(path.join(planted, '.seekwide', 'imports', 'server_logs.json'), ' '.repeat(store.LOG_STORE_BYTES + 1));
      await assert.rejects(store.loadLogImport(planted), { code: 'STORE_FILE_TOO_LARGE' });
    } finally {
      await rm(planted, { recursive: true, force: true });
    }
  });

  it('no kind is read through a .seekwide that is a link', async () => {
    const planted = await mkdtemp(path.join(os.tmpdir(), 'seekwide-import-link-'));
    const linked = path.join(planted, 'project');
    const outside = path.join(planted, 'outside');
    /** @type {[keyof typeof store, string, object][]} */
    const files = KINDS.map(({ load, valid }) => [load, valid.source, valid]);
    files.push(['loadPageImports', 'google_search_console_pages', { schema_version: 1, pages: [] }]);
    try {
      await mkdir(path.join(outside, 'imports'), { recursive: true });
      await mkdir(linked);
      await symlink(outside, path.join(linked, '.seekwide'));
      for (const [load, source, value] of files) {
        await writeFile(path.join(outside, 'imports', `${source}.json`), JSON.stringify(value));
        await assert.rejects(/** @type {any} */ (store[load])(linked, source), { code: 'UNSAFE_STORE' }, source);
      }
    } finally {
      await rm(planted, { recursive: true, force: true });
    }
  });

  it('a source that is not one of the kind is a mistake of the caller, before any path is made', async () => {
    await assert.rejects(store.loadAiImport(project, /** @type {any} */ ('../profile')), { name: 'TypeError', message: 'Unknown AI import source "../profile".' });
    await assert.rejects(store.saveReviewImport(project, /** @type {any} */ ({ source: 'constructor' })), { name: 'TypeError', message: 'Unknown reviews report source "constructor".' });
    await assert.rejects(store.saveAiImport(project, /** @type {any} */ (null)), TypeError);
  });
});
