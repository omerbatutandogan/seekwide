// The report's part on Google Trends' related searches: the rising and the top
// list of a Related queries download, each with its relative interest and its
// change. Google Trends' figures, relative to the searched term; they change no
// check, finding or score.

/** @import { TrendsImport, TrendsList } from '../imports/trends-record.js' */

import { TRENDS_LISTED } from '../imports/trends-data.js';
import { stripHidden } from '../util/strings.js';
import { formatCount } from './search.js';

export const TRENDS_SUPPLIED =
  'Related searches from Google Trends, from the Related queries files the user downloaded. Seekwide did not measure them. ' +
  'The files do not name the term that was searched in Google Trends.';

export const TRENDS_REPORT_NOTE =
  'Interest is relative, from 0 to 100, for the term that was searched in Google Trends. It is not a count of searches, and it cannot be compared with Search Console or Bing numbers. ' +
  'Change is Breakout (Google Trends\' word for a very large rise) or the change in percent. ' +
  'These searches are related to the searched term, not to the site, so many may not fit it; they change no check and no score.';

export const TRENDS_UNREADABLE = 'The stored Google Trends import (.seekwide/imports/google_trends_related.json) is damaged or was not written by Seekwide, so it is left out. Import the Related queries files again.';

const HEADINGS = { rising: 'Rising searches', top: 'Top searches', unknown: 'Searches from a file whose name does not say top or rising' };

/**
 * @typedef {Object} TrendsListView
 * @property {string} heading
 * @property {string} file
 * @property {string} imported
 * @property {string} period
 * @property {string} geo
 * @property {{query: string, interest: string, change: string}[]} rows
 * @property {string[]} notes
 */

/**
 * @typedef {Object} TrendsView
 * @property {string} supplied
 * @property {TrendsListView[]} lists  Rising first, then top, then a list of unknown kind.
 * @property {string[]} notes
 */

/** @param {'breakout'|number} change */
const changeText = (change) => (change === 'breakout' ? 'Breakout' : `${change > 0 ? '+' : ''}${formatCount(change)}%`);

/**
 * @param {TrendsList} list
 * @returns {TrendsListView}
 */
function viewList(list) {
  const rows = list.rows.slice(0, TRENDS_LISTED).map((row) => ({
    // The stored import has no hidden characters; removed again so the HTML report never carries one.
    query: stripHidden(row.query),
    interest: String(row.interest),
    change: changeText(row.change),
  }));
  /** @type {string[]} */
  const notes = [];
  if (list.rows.length > rows.length) notes.push(`The first ${rows.length} of ${formatCount(list.rows.length)} searches are listed.`);
  if (list.counts.merged_rows > 0) notes.push(`${formatCount(list.counts.merged_rows)} row${list.counts.merged_rows === 1 ? '' : 's'} of the file repeated a search; the first of each was kept.`);
  return {
    heading: HEADINGS[list.kind],
    file: list.file.path,
    imported: list.imported_at.slice(0, 10),
    period: list.period === null ? 'Not in the file name' : `${list.period.start} to ${list.period.end}`,
    geo: list.geo ?? 'Not in the file name',
    rows,
    notes,
  };
}

/**
 * The part on Google Trends' related searches, or null without an import. Pure.
 * @param {{data: TrendsImport|null, note: string|null}|null} entry  `data` null with `note` when the stored import
 *   could not be read: the part then says so instead of failing the report.
 * @returns {TrendsView|null}
 */
export function viewTrends(entry) {
  if (entry === null) return null;
  if (entry.data === null) return { supplied: TRENDS_SUPPLIED, lists: [], notes: [entry.note ?? TRENDS_UNREADABLE] };
  return { supplied: TRENDS_SUPPLIED, lists: entry.data.lists.map(viewList), notes: [TRENDS_REPORT_NOTE] };
}
