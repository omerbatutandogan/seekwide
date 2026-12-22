// The report's part on internal link suggestions: the pages that mention the
// search of a page target without linking to that page, from the findings of
// seo.keywords.unlinked_mention, each with the sentence where the words stand.
// Text of the audited pages and of the profile: shown only as code, never as
// markup or a link. Information only; it changes no check, finding or score.

/** @import { Run } from '../types.js' */

import { clip } from '../util/strings.js';
import { formatCount } from './search.js';
import { compareText, num, obj, str, text } from './values.js';

export const INTERNAL_LINKS_CHECK = 'seo.keywords.unlinked_mention';
/** Rows shown, at most. */
export const INTERNAL_LINKS_LISTED = 25;
const QUERY_SHOWN = 100;
const SENTENCE_SHOWN = 300;

export const INTERNAL_LINKS_SUPPLIED =
  'Pages whose visible text mentions the search a page is meant for (page_targets in the site profile, or the top search of a Search Console export of one page) and that have no link to that page.';

export const INTERNAL_LINKS_NOTE =
  'A mention does not always call for a link: add one where it helps the reader. The search is only an example of link text; vary the words so each link reads naturally in its sentence, never the same exact words on every link.';

export const INTERNAL_LINKS_NONE = 'No crawled page mentions the search of a page target without linking to its page.';

export const INTERNAL_LINKS_OLD_CRAWL =
  'This crawl was made before rule set 0.3.7, so only the first 2,000 characters of each page were read; crawl again for complete suggestions.';

/**
 * Whether a rule set version is older than 0.3.7, when the sentence and whole pages came in. An unreadable one is not.
 * @param {string} version
 */
function olderThanSentences(version) {
  const parts = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (parts === null) return false;
  const [major, minor, patch] = parts.slice(1).map(Number);
  return major === 0 && (minor < 3 || (minor === 3 && patch < 7));
}

/**
 * @typedef {Object} InternalLinkRow
 * @property {string} from      The page to edit.
 * @property {string} to        The page to link to.
 * @property {string} query     The search, as the profile or the export wrote it.
 * @property {string} sentence  Where the search's words stand on the page; '—' when the run does not say.
 */

/**
 * @typedef {Object} InternalLinksView
 * @property {string} supplied
 * @property {InternalLinkRow[]} rows
 * @property {string[]} notes
 */

/**
 * The part on internal link suggestions, or null when the run did not run `seo.keywords.unlinked_mention` (no page
 * targets, or no seo module), as the keyword parts are left out without their import. Pure.
 * @param {Run} run
 * @returns {InternalLinksView|null}
 */
export function viewInternalLinks(run) {
  const ran = run.checks.some((check) => obj(check).id === INTERNAL_LINKS_CHECK && obj(check).status === 'run');
  if (!ran) return null;
  const found = run.findings.map(obj).filter((finding) => finding.check_id === INTERNAL_LINKS_CHECK).map((finding) => {
    const observed = obj(obj(finding.evidence).observed);
    return {
      profile: observed.source !== 'search_console',
      impressions: num(observed.impressions),
      from: str(finding.url),
      to: str(observed.target_url),
      // Text from the run file: whitespace and hidden characters removed, clipped again.
      query: clip(text(observed.query), QUERY_SHOWN),
      sentence: clip(text(observed.sentence), SENTENCE_SHOWN),
      excerptOnly: observed.excerpt_only === true,
    };
  }).filter((row) => row.from !== '' && row.to !== '');
  if (found.length === 0) return { supplied: INTERNAL_LINKS_SUPPLIED, rows: [], notes: [INTERNAL_LINKS_NONE] };
  // The profile's targets first (the user's own), then the most impressions, then by address.
  found.sort((a, b) => Number(b.profile) - Number(a.profile) || b.impressions - a.impressions || compareText(a.to, b.to) || compareText(a.from, b.from));
  const rows = found.slice(0, INTERNAL_LINKS_LISTED).map(({ from, to, query, sentence }) => ({ from, to, query, sentence: sentence || '—' }));
  /** @type {string[]} */
  const notes = [];
  if (found.length > rows.length) notes.push(`And ${formatCount(found.length - rows.length)} more: the findings of ${INTERNAL_LINKS_CHECK} list them all.`);
  if (found.some((row) => row.excerptOnly)) notes.push(INTERNAL_LINKS_OLD_CRAWL);
  if (rows.some((row) => row.sentence === '—')) {
    notes.push(olderThanSentences(str(run.rules_version))
      ? '— : audits made before rule set 0.3.7 do not record the sentence, and read only the first 2,000 characters of each page; audit again to see it.'
      : '— : the words of the search could not be placed in the page\'s text again, so no sentence is shown.');
  }
  notes.push(INTERNAL_LINKS_NOTE);
  return { supplied: INTERNAL_LINKS_SUPPLIED, rows, notes };
}
