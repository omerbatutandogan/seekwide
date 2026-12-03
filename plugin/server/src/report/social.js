// The report's section on search on social platforms, from a table of search
// terms the user filled in from what TikTok, Instagram, Pinterest and others
// show in their analytics. Entered by the user, not measured; it changes no
// check, finding or score.

/** @import { SocialImport } from '../imports/social-record.js' */

import { PLATFORM_NAMES, SOCIAL_PLATFORMS } from '../imports/social-data.js';

/** Search terms listed per platform. */
export const SOCIAL_TERMS_LISTED = 25;

export const SOCIAL_SUPPLIED =
  'Entered by the user from what the platforms show in their own analytics. Seekwide did not measure these figures and sent no request to the platforms.';

/**
 * @typedef {Object} SocialView
 * @property {string} supplied
 * @property {string} file
 * @property {string} imported
 * @property {string} period
 * @property {{name: string, figures: {label: string, value: string}[], rows: {term: string, views: string, share: string}[], notes: string[]}[]} platforms
 * @property {string[]} notes
 */

const count = (/** @type {number} */ value) => value.toLocaleString('en-US');

/**
 * The section on search on social platforms, or null without an import.
 * @param {SocialImport|null} data
 * @returns {SocialView|null}
 */
export function viewSocial(data) {
  if (data === null) return null;
  const platforms = SOCIAL_PLATFORMS.flatMap((platform) => {
    const rows = data.rows.filter((row) => row.platform === platform);
    if (rows.length === 0) return [];
    const counted = rows.filter((row) => row.views !== null);
    /** @type {{label: string, value: string}[]} */
    const figures = [{ label: 'Search terms', value: count(rows.length) }];
    if (counted.length > 0) {
      figures.push({ label: counted.length === rows.length ? 'Views from these terms' : `Views from the ${count(counted.length)} terms with a count`, value: count(counted.reduce((sum, row) => sum + /** @type {number} */ (row.views), 0)) });
    }
    /** @type {string[]} */
    const notes = rows.length > SOCIAL_TERMS_LISTED ? [`The first ${SOCIAL_TERMS_LISTED} of ${count(rows.length)} terms are listed, most views first.`] : [];
    return [{
      name: PLATFORM_NAMES[platform],
      figures,
      rows: rows.slice(0, SOCIAL_TERMS_LISTED).map((row) => ({
        term: row.term,
        views: row.views === null ? '—' : count(row.views),
        share: row.share === null ? '—' : `${row.share.toFixed(1)} %`,
      })),
      notes,
    }];
  });
  /** @type {string[]} */
  const notes = ['The terms are what people searched for inside each platform before they found a post; they say which topics people look for there, not how the site does in web search.'];
  if (data.rows.some((row) => row.share !== null)) notes.push('A share is the part of one post\'s search views that came from the term, as the platform shows it for that post.');
  if (data.counts.merged_rows > 0) notes.push(`${count(data.counts.merged_rows)} row${data.counts.merged_rows === 1 ? '' : 's'} repeated a term on the same platform and ${data.counts.merged_rows === 1 ? 'was' : 'were'} combined: the views were added up and the share left out.`);
  return {
    supplied: SOCIAL_SUPPLIED,
    file: data.file.path,
    imported: data.imported_at.slice(0, 10),
    period: data.period === null ? 'Not stated' : `${data.period.start} to ${data.period.end}`,
    platforms,
    notes,
  };
}
