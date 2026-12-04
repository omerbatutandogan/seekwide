// Reach on social platforms, from analytics exports the user downloaded. Not
// search: these files hold views, visits and clicks, never the terms people
// searched for. The forms read are the ones real downloads had
// (docs/IMPORTS.md, 2026-12-03):
//
//   TikTok Studio, Analytics, Overview, download (tiktok_overview): a zip
//   named Overview_<first day>_<numbers>_<account>.zip holding Overview.csv,
//   UTF-8 with a byte order mark:
//     "Date","Video Views","Profile Views","Likes","Comments","Shares"
//     "4 December","5019","24","129","3","4"
//   one row per day, in order, the day written without its year. A count can
//   be negative (a day's comments came out as -1).
//
//   X's account analytics, content, export (x_post_analytics):
//   account_analytics_content_<first day>_<last day>.csv, UTF-8, headers in the
//   interface's language (Turkish seen: Gönderi kimliği, Tarih, Metni gönderi
//   olarak yayınla, Gönderi Bağlantısı, Görüntülenmeler, Beğeni, Etkileşimler,
//   ..., Profil ziyaretleri, ..., URL Tıklanma Sayısı, ...), one row per post,
//   the date written "Wed, Nov 25, 2026". A post's text is never kept.

/** @import { Cell } from './xlsx.js' */

import { fold } from './columns.js';
import { ImportError, malformed } from './errors.js';
import { parseCount, parseDate } from './values.js';

export const REACH_SOURCES = /** @type {const} */ (['tiktok_overview', 'x_post_analytics']);
/** @typedef {typeof REACH_SOURCES[number]} ReachSource */

/** The platform of each source, as the profile's social_platforms names it. */
export const REACH_PLATFORM = Object.freeze(/** @type {Record<ReachSource, 'tiktok'|'x'>} */ ({ tiktok_overview: 'tiktok', x_post_analytics: 'x' }));

/** Posts kept from an X export, most URL clicks first. */
export const TOP_POSTS = 20;
/** Days in a TikTok export. TikTok offers at most a year. */
export const MAX_DAYS = 400;

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const SHORT_MONTHS = MONTHS.map((month) => month.slice(0, 3));
const TIKTOK_DAY = /^(\d{1,2}) ([A-Za-z]+)$/;
const TIKTOK_FILE = /^Overview_(\d{4}-\d{2}-\d{2})_/;
const X_DATE = /^[A-Za-z]{3}, ([A-Za-z]{3}) (\d{1,2}), (\d{4})$/;
const X_FILE = /^account_analytics_content_(\d{4}-\d{2}-\d{2})_(\d{4}-\d{2}-\d{2})\b/;
const X_POST = /^https:\/\/(?:x|twitter)\.com\/[A-Za-z0-9_]{1,15}\/status\/\d{1,25}$/;
const SIGNED = /^-\d{1,12}$/;

const TIKTOK_HOW = 'In TikTok Studio on the desktop site open Analytics, the Overview tab, choose the date range, and use the download button; import the zip as it was downloaded.';
const X_HOW = 'On x.com open Analytics, the Content tab, choose the date range, and use Export data; import the CSV as it was downloaded.';

const TIKTOK_COLUMNS = /** @type {const} */ ({ date: 'date', video_views: 'video views', profile_views: 'profile views', likes: 'likes', comments: 'comments', shares: 'shares' });
const X_COLUMNS = /** @type {const} */ ({
  date: ['tarih'],
  url: ['gonderi baglantisi'],
  impressions: ['goruntulenmeler'],
  likes: ['begeni'],
  engagements: ['etkilesimler'],
  new_follows: ['yeni takip sayisi'],
  profile_visits: ['profil ziyaretleri'],
  url_clicks: ['url tiklanma sayisi'],
});

/**
 * @typedef {{date: string, video_views: number, profile_views: number, likes: number, comments: number, shares: number}} TiktokDay
 * @typedef {Object} TiktokTables
 * @property {{start: string, end: string, from: 'file_name'|'user'}} period
 * @property {TiktokDay[]} days  One per day, in order.
 * @property {{video_views: number, profile_views: number, likes: number, comments: number, shares: number}} totals
 * @property {{negative_values: number}} counts
 */

/**
 * @typedef {{date: string, url: string|null, impressions: number, engagements: number, url_clicks: number, profile_visits: number}} XPost
 * @typedef {Object} XTables
 * @property {{start: string, end: string, from: 'file_name'|'posts'}} period
 * @property {{posts: number, impressions: number, likes: number, engagements: number, new_follows: number, profile_visits: number, url_clicks: number}} totals
 * @property {XPost[]} top  At most TOP_POSTS, most URL clicks first, then most impressions, then the date and address.
 * @property {{skipped_rows: number}} counts
 */

/** @param {Cell|undefined} cell */
const textOf = (cell) => (typeof cell === 'number' ? String(cell) : typeof cell === 'string' ? cell.trim() : '');
/** @param {Cell[]} row */
const isBlank = (row) => row.every((cell) => textOf(cell) === '');
/** @param {Cell[]} header @param {readonly string[]} names */
const columnOf = (header, names) => header.findIndex((cell) => typeof cell === 'string' && cell.length <= 100 && names.includes(fold(cell)));
/** @param {string} day @param {number} offset */
const addDays = (day, offset) => new Date(Date.parse(`${day}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
/** @param {number} value */
const safe = (value) => {
  if (!Number.isSafeInteger(value)) throw malformed('the counts add up to more than a number Seekwide can count exactly');
  return value;
};

/**
 * A daily count of TikTok's: a whole number, which can be negative.
 * @param {Cell|undefined} cell
 * @param {string} where
 */
function signedCount(cell, where) {
  const text = textOf(cell);
  if (SIGNED.test(text)) return Number(text);
  const value = parseCount(cell);
  if (value === undefined) throw malformed(`${where} has a count that is not a whole number`);
  return value;
}

/**
 * The days of TikTok Studio's Overview download.
 * @param {{rows: Cell[][]}[]} tables
 * @param {string} fileName  The name of the imported file, which states the first day.
 * @param {{start: string, end: string}|undefined} stated  The dates the user gave, if any.
 * @returns {TiktokTables}
 */
export function tiktokTables(tables, fileName, stated) {
  const found = tables.filter(({ rows }) => columnOf(rows[0] ?? [], [TIKTOK_COLUMNS.date]) !== -1 && columnOf(rows[0] ?? [], [TIKTOK_COLUMNS.video_views]) !== -1);
  if (found.length !== 1) throw new ImportError('UNSUPPORTED', `The file is not TikTok Studio's Overview download: a table with the columns Date and Video Views. ${TIKTOK_HOW}`);
  const { rows } = found[0];
  const header = rows[0];
  const columns = /** @type {Record<keyof typeof TIKTOK_COLUMNS, number>} */ (Object.fromEntries(Object.entries(TIKTOK_COLUMNS).map(([key, name]) => [key, columnOf(header, [name])])));
  const missing = Object.entries(columns).filter(([, index]) => index === -1).map(([key]) => TIKTOK_COLUMNS[/** @type {keyof typeof TIKTOK_COLUMNS} */ (key)]);
  if (missing.length > 0) throw new ImportError('UNSUPPORTED', `The table has no column ${missing.join(', ')}. ${TIKTOK_HOW}`);
  const body = rows.slice(1).filter((row) => !isBlank(row));
  if (body.length === 0) throw new ImportError('EMPTY', `The table has no day. Choose a date range, then download again. ${TIKTOK_HOW}`);
  if (body.length > MAX_DAYS) throw malformed(`the table has more than ${MAX_DAYS} days`);
  const named = TIKTOK_FILE.exec(fileName.split(/[\\/]/).pop() ?? '');
  const fromName = named === null ? null : parseDate(named[1]);
  const start = stated?.start ?? fromName;
  if (start === null) {
    throw new ImportError('UNSUPPORTED', 'TikTok writes the days without their year, and the file name does not give the first day (it is Overview_<first day>_... as downloaded). Call again with period_start and period_end, the date range chosen in TikTok Studio.');
  }
  /** @type {TiktokDay[]} */
  const days = [];
  let negative = 0;
  body.forEach((row, index) => {
    const where = `row ${index + 2}`;
    if (row.length > header.length) throw malformed(`${where} has more values than the header has columns`);
    const date = addDays(start, index);
    const written = TIKTOK_DAY.exec(textOf(row[columns.date]));
    if (written === null || Number(written[1]) !== Number(date.slice(8, 10)) || MONTHS.indexOf(written[2].toLowerCase()) !== Number(date.slice(5, 7)) - 1) {
      throw malformed(`${where} is not the day after the row before it, counted from ${start}${stated === undefined ? ', the first day the file name gives' : ''}`);
    }
    /** @type {TiktokDay} */
    const day = { date, video_views: 0, profile_views: 0, likes: 0, comments: 0, shares: 0 };
    for (const key of /** @type {const} */ (['video_views', 'profile_views', 'likes', 'comments', 'shares'])) {
      day[key] = signedCount(row[columns[key]], where);
      if (day[key] < 0) negative += 1;
    }
    days.push(day);
  });
  const end = days[days.length - 1].date;
  if (stated !== undefined && stated.end !== end) {
    throw new ImportError('UNSUPPORTED', `The file has ${days.length} days, so counted from ${start} it ends on ${end}, not on ${stated.end}. Give the date range chosen in TikTok Studio.`);
  }
  const totals = { video_views: 0, profile_views: 0, likes: 0, comments: 0, shares: 0 };
  for (const day of days) for (const key of /** @type {(keyof typeof totals)[]} */ (Object.keys(totals))) totals[key] = safe(totals[key] + day[key]);
  return { period: { start, end, from: stated === undefined ? 'file_name' : 'user' }, days, totals, counts: { negative_values: negative } };
}

/**
 * A post's date as X writes it ("Wed, Nov 25, 2026"), or null.
 * @param {string} text
 */
function xDate(text) {
  const match = X_DATE.exec(text);
  if (match === null) return null;
  const month = SHORT_MONTHS.indexOf(match[1].toLowerCase());
  if (month === -1) return null;
  return parseDate(`${match[3]}-${String(month + 1).padStart(2, '0')}-${match[2].padStart(2, '0')}`);
}

/**
 * The posts of X's content export.
 * @param {{rows: Cell[][]}[]} tables
 * @param {string} fileName  The name of the imported file, which states the date range.
 * @returns {XTables}
 */
export function xTables(tables, fileName) {
  const found = tables.filter(({ rows }) => columnOf(rows[0] ?? [], X_COLUMNS.url) !== -1 && columnOf(rows[0] ?? [], X_COLUMNS.impressions) !== -1);
  if (found.length !== 1) {
    throw new ImportError('UNSUPPORTED', `The file is not X's content export as Seekwide has seen it: a table with the columns Gönderi Bağlantısı and Görüntülenmeler (an interface in Turkish; other languages are not read yet). ${X_HOW}`);
  }
  const { rows } = found[0];
  const header = rows[0];
  const columns = /** @type {Record<keyof typeof X_COLUMNS, number>} */ (Object.fromEntries(Object.entries(X_COLUMNS).map(([key, names]) => [key, columnOf(header, names)])));
  const missing = Object.entries(columns).filter(([, index]) => index === -1).map(([key]) => key);
  if (missing.length > 0) throw new ImportError('UNSUPPORTED', `The table lacks columns Seekwide reads (${missing.join(', ')}). ${X_HOW}`);
  /** @type {XPost[]} */
  const posts = [];
  const totals = { posts: 0, impressions: 0, likes: 0, engagements: 0, new_follows: 0, profile_visits: 0, url_clicks: 0 };
  let skipped = 0;
  let first = '';
  let last = '';
  /** @param {Cell|undefined} cell @param {string} where */
  const count = (cell, where) => {
    // X leaves a cell empty where nothing was counted.
    if (textOf(cell) === '') return 0;
    const value = parseCount(cell);
    if (value === undefined) throw malformed(`${where} has a count that is not a whole number`);
    return value;
  };
  rows.slice(1).forEach((row, index) => {
    if (isBlank(row)) return;
    const where = `row ${index + 2}`;
    if (row.length > header.length) throw malformed(`${where} has more values than the header has columns`);
    const date = xDate(textOf(row[columns.date]));
    if (date === null) {
      skipped += 1;
      return;
    }
    const link = textOf(row[columns.url]);
    const post = {
      date,
      url: X_POST.test(link) ? link : null,
      impressions: count(row[columns.impressions], where),
      engagements: count(row[columns.engagements], where),
      url_clicks: count(row[columns.url_clicks], where),
      profile_visits: count(row[columns.profile_visits], where),
    };
    totals.posts += 1;
    totals.impressions = safe(totals.impressions + post.impressions);
    totals.likes = safe(totals.likes + count(row[columns.likes], where));
    totals.engagements = safe(totals.engagements + post.engagements);
    totals.new_follows = safe(totals.new_follows + count(row[columns.new_follows], where));
    totals.profile_visits = safe(totals.profile_visits + post.profile_visits);
    totals.url_clicks = safe(totals.url_clicks + post.url_clicks);
    if (first === '' || date < first) first = date;
    if (last === '' || date > last) last = date;
    posts.push(post);
  });
  if (posts.length === 0) throw new ImportError('EMPTY', `The table has no post with a date. Choose a longer date range, then export again. ${X_HOW}`);
  const named = X_FILE.exec(fileName.split(/[\\/]/).pop() ?? '');
  const nameStart = named === null ? null : parseDate(named[1]);
  const nameEnd = named === null ? null : parseDate(named[2]);
  const period = nameStart !== null && nameEnd !== null && nameStart <= first && last <= nameEnd
    ? { start: nameStart, end: nameEnd, from: /** @type {const} */ ('file_name') }
    : { start: first, end: last, from: /** @type {const} */ ('posts') };
  const top = posts
    .sort((a, b) => b.url_clicks - a.url_clicks || b.impressions - a.impressions || (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) || (String(a.url) < String(b.url) ? -1 : String(a.url) > String(b.url) ? 1 : 0))
    .slice(0, TOP_POSTS);
  return { period, totals, top, counts: { skipped_rows: skipped } };
}
