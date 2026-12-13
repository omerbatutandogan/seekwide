// The search performance section of the report, built from imported exports,
// and the order of findings that the imported impressions give. The numbers
// come from a file the user supplied; they are shown as such and never change
// a check, a finding or a score.

/** @import { SearchImport } from '../imports/parse.js' */
/** @import { PageMatch } from '../imports/match.js' */
/** @import { FindingView } from './findings.js' */

import { fold } from '../imports/columns.js';
import { trafficOf } from '../imports/match.js';
import { clicksOverImpressions, weightedPosition } from '../imports/search-data.js';
import { SEVERITIES } from '../config.js';
import { clip } from '../util/strings.js';
import { plural } from './facts.js';

/**
 * @typedef {{brands: string[], targets: string[]}} SearchTerms
 *   From the project profile: the brand's names, to count brand searches apart, and the target queries.
 * @typedef {{data: SearchImport, match: PageMatch, terms?: SearchTerms}} SearchEntry
 */
/** @typedef {{impressions: number, clicks: number}} Traffic */

const TOP_PAGES = 10;
/** Pages with fewer impressions are not compared by click-through rate. */
export const CTR_MIN_IMPRESSIONS = 100;
/** Fewest compared pages a position band needs for its median to be used. */
export const CTR_MIN_BAND_PAGES = 5;
/** A page is listed when its click-through rate is below this share of its band's median. */
export const CTR_SHARE = 0.5;
const CTR_LISTED = 10;
/** Position bands, by the page's average position rounded to a whole number: 1, 2, 3, 4–5 and 6–10. */
const BANDS = [{ label: '1', low: 1, high: 1 }, { label: '2', low: 2, high: 2 }, { label: '3', low: 3, high: 3 }, { label: '4–5', low: 4, high: 5 }, { label: '6–10', low: 6, high: 10 }];
/** Findings about what a search result shows of a page: its title and its description. */
const SNIPPET_CHECKS = /^(?:seo\.title\.|seo\.meta_description\.|sxo\.title\.)/;
export const CTR_TOO_FEW = 'Too few pages to compare: each position band needs 5 pages with 100 or more impressions.';
export const CTR_NONE = 'No page has a click-through rate under half the median at its position.';
export const CTR_NOTE =
  'Pages whose click-through rate is under half the median of the site\'s own pages at about the same position, among pages with 100 or more impressions. ' +
  'Neither Google nor Bing publishes an expected click-through rate for a position, so pages are compared only with each other. ' +
  'A low rate can come from the title and description, from what else the results page shows, or from what people searched for; it is a place to look, not a finding.';
const SOURCE_NAMES = { google_search_console: 'Google Search Console', bing_webmaster_tools: 'Bing Webmaster Tools' };
const REPORT_NAMES = { google_search_console: 'Performance report', bing_webmaster_tools: 'Search Performance report' };
/** Queries listed in the table of top queries. */
const TOP_QUERIES = 10;
/** Average positions from here to `NEAR_HIGH` are "within reach": the end of the first page and the second page. */
export const NEAR_LOW = 8;
export const NEAR_HIGH = 20;
/** Queries with fewer impressions are not listed as within reach. */
export const NEAR_MIN_IMPRESSIONS = 50;
const NEAR_LISTED = 10;
export const NEAR_NOTE =
  'Queries whose average position is from 8 to 20, the end of the first page of results and the second, with 50 or more impressions. ' +
  'A small improvement to the page that ranks for one can move it up to where people click; which page that is, the export does not say.';
export const QUERY_CTR_NOTE =
  'Queries whose click-through rate is under half the median of the site\'s own queries at about the same position, among queries with 100 or more impressions. ' +
  'Neither Google nor Bing publishes an expected rate for a position, so queries are compared only with each other. ' +
  'A low rate can come from the title and description of the page shown, from what else the results page shows, or from what people wanted; it is a place to look, not a finding.';
export const QUERY_CTR_TOO_FEW = 'Too few queries to compare: a position band needs 5 queries with 100 or more impressions, and none has them.';
export const QUERY_CTR_NONE = 'No query has a click-through rate under half the median at its position.';
export const BRAND_MISSING = 'The profile names no brand, so brand searches are not counted apart. Add the brand\'s names with setup.';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const SEARCH_ORDER_NOTE =
  'With imported search data, findings of the same severity are listed by the impressions of the pages they are on, most first: a finding about the whole site counts the site\'s impressions, and a page the export does not list counts none. ' +
  'The order is all that changes; the checks, findings and scores are the same as without the data.';

/**
 * A whole number with thousands separated by commas: 12,345.
 * @param {number} value
 * @returns {string}
 */
export function formatCount(value) {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * @param {number} clicks
 * @param {number} impressions
 * @returns {string}  Clicks divided by impressions, as Google and Bing define the click-through rate.
 */
const ctrText = (clicks, impressions) => (impressions > 0 ? `${((clicks / impressions) * 100).toFixed(1)}%` : '—');

/** @param {number|null} value */
const positionText = (value) => (value === null ? '—' : value.toFixed(1));

/** @param {string} iso */
function dayText(iso) {
  const date = new Date(iso);
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** @param {number[]} values  Not empty. */
function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * The pages of an import whose click-through rate is low for their position, compared with the import's own pages in
 * the same position band. Pure.
 * @param {SearchImport} data
 * @param {(page: SearchImport['pages'][number]) => string} addressOf  The audit's address for a row of the export's pages.
 * @param {Map<string, string[]>} snippetFindings  Titles of the run's title and description findings per page address.
 */
export function lowClickThrough(data, addressOf, snippetFindings) {
  const { bands, low } = compareInBands(data.pages);
  low.sort((a, b) => b.row.impressions - a.row.impressions || (a.row.url < b.row.url ? -1 : 1));
  return {
    bands: bands.map((band) => ({ label: band.label, pages: band.rows, median: band.median === null ? '—' : `${(band.median * 100).toFixed(1)}%` })),
    compared: bands.some((band) => band.median !== null),
    listed: low.length,
    pages: low.slice(0, CTR_LISTED).map((entry) => ({
      url: entry.row.url,
      impressions: formatCount(entry.row.impressions),
      position: positionText(entry.row.position),
      ctr: ctrText(entry.row.clicks, entry.row.impressions),
      median: `${(entry.median * 100).toFixed(1)}%`,
      snippet: snippetFindings.get(addressOf(entry.row)) ?? [],
    })),
    note: CTR_NOTE,
  };
}

/**
 * The rows of a table compared by click-through rate within position bands. Pure.
 * @template {{clicks: number, impressions: number, position: number|null}} R
 * @param {R[]} rows
 * @returns {{bands: {label: string, rows: number, median: number|null}[], low: {row: R, band: string, median: number}[]}}
 */
function compareInBands(rows) {
  /** @type {Map<string, R[]>} */
  const groups = new Map(BANDS.map((band) => [band.label, []]));
  for (const row of rows) {
    if (row.position === null || row.impressions < CTR_MIN_IMPRESSIONS) continue;
    const rounded = Math.round(row.position);
    const band = BANDS.find((item) => rounded >= item.low && rounded <= item.high);
    if (band !== undefined) groups.get(band.label)?.push(row);
  }
  const bands = [];
  const low = [];
  for (const band of BANDS) {
    const members = /** @type {R[]} */ (groups.get(band.label));
    if (members.length < CTR_MIN_BAND_PAGES) {
      bands.push({ label: band.label, rows: members.length, median: null });
      continue;
    }
    const mid = median(members.map((row) => row.clicks / row.impressions));
    bands.push({ label: band.label, rows: members.length, median: mid });
    for (const row of members) if (row.clicks / row.impressions < mid * CTR_SHARE) low.push({ row, band: band.label, median: mid });
  }
  return { bands, low };
}

/**
 * Whether a folded query names a folded brand: as whole words, or, for a name of several words, as one word
 * written without its spaces ("harborcoffee").
 * @param {string} query
 * @param {string} brand
 */
function namesBrand(query, brand) {
  if (brand === '') return false;
  if (` ${query} `.includes(` ${brand} `)) return true;
  // Only a name of several words is looked for without its spaces; one word inside another ("acme" in "acmeville") is not the brand.
  if (!brand.includes(' ')) return false;
  return query.split(' ').includes(brand.replace(/ /g, ''));
}

/**
 * What an import says about the searches people made, for the report; null when it has no queries. Pure.
 * @param {SearchImport} data
 * @param {SearchTerms} [terms]
 */
export function viewQueries(data, terms) {
  if (data.queries.length === 0) return null;
  const brands = (terms?.brands ?? []).map(fold).filter((name) => name !== '');
  const isBrand = (/** @type {string} */ query) => brands.some((brand) => namesBrand(fold(query), brand));
  /** @param {SearchImport['queries'][number]} row */
  const line = (row) => ({
    query: row.query,
    clicks: formatCount(row.clicks),
    impressions: formatCount(row.impressions),
    ctr: ctrText(row.clicks, row.impressions),
    position: positionText(row.position),
    brand: brands.length > 0 && isBrand(row.query),
  });
  const near = data.queries
    .filter((row) => row.position !== null && row.position >= NEAR_LOW && row.position <= NEAR_HIGH && row.impressions >= NEAR_MIN_IMPRESSIONS)
    .sort((a, b) => b.impressions - a.impressions || (a.query < b.query ? -1 : 1));
  const { bands, low } = compareInBands(data.queries);
  low.sort((a, b) => b.row.impressions - a.row.impressions || (a.row.query < b.row.query ? -1 : 1));
  let brand = null;
  if (brands.length > 0) {
    const sums = { brand: { queries: 0, clicks: 0, impressions: 0 }, other: { queries: 0, clicks: 0, impressions: 0 } };
    for (const row of data.queries) {
      const part = isBrand(row.query) ? sums.brand : sums.other;
      part.queries += 1;
      part.clicks += row.clicks;
      part.impressions += row.impressions;
    }
    brand = [
      { label: 'Brand searches', queries: formatCount(sums.brand.queries), clicks: formatCount(sums.brand.clicks), impressions: formatCount(sums.brand.impressions), ctr: ctrText(sums.brand.clicks, sums.brand.impressions) },
      { label: 'Other searches', queries: formatCount(sums.other.queries), clicks: formatCount(sums.other.clicks), impressions: formatCount(sums.other.impressions), ctr: ctrText(sums.other.clicks, sums.other.impressions) },
    ];
  }
  // Rows that differ only in letter case or accents ("Pricing", "pricing") are one target: their counts are added up
  // and their positions weighted by impressions (review of 2026-12-13).
  /** @type {Map<string, SearchImport['queries']>} */
  const byFolded = new Map();
  for (const row of data.queries) byFolded.set(fold(row.query), [...(byFolded.get(fold(row.query)) ?? []), row]);
  /** @param {SearchImport['queries']} rows */
  const combined = (rows) => ({
    clicks: rows.reduce((sum, row) => sum + row.clicks, 0),
    impressions: rows.reduce((sum, row) => sum + row.impressions, 0),
    position: rows.length === 1 ? rows[0].position : weightedPosition(rows),
  });
  const targets = (terms?.targets ?? []).map((target) => {
    const rows = byFolded.get(fold(target));
    const row = rows === undefined ? undefined : combined(rows);
    return row === undefined
      ? { query: target, found: false, clicks: '—', impressions: '—', ctr: '—', position: '—' }
      : { query: target, found: true, clicks: formatCount(row.clicks), impressions: formatCount(row.impressions), ctr: ctrText(row.clicks, row.impressions), position: positionText(row.position) };
  });
  const listedClicks = data.queries.reduce((sum, row) => sum + row.clicks, 0);
  /** @type {string[]} */
  const notes = [];
  if (data.totals.clicks > listedClicks) {
    notes.push(`The queries in the export add up to ${formatCount(listedClicks)} of the ${formatCount(data.totals.clicks)} clicks in the totals. Search Console leaves out rare queries to protect searchers' privacy${data.queries.length >= 1000 ? ' and exports at most 1,000 rows' : ''}, so the rest came from searches the file does not list.`);
  }
  return {
    count: formatCount(data.queries.length),
    top: data.queries.slice(0, TOP_QUERIES).map(line),
    near: { listed: near.length, rows: near.slice(0, NEAR_LISTED).map(line), note: NEAR_NOTE },
    clickThrough: {
      compared: bands.some((band) => band.median !== null),
      bands: bands.map((band) => ({ label: band.label, rows: band.rows, median: band.median === null ? '—' : `${(band.median * 100).toFixed(1)}%` })),
      listed: low.length,
      rows: low.slice(0, CTR_LISTED).map((entry) => ({ ...line(entry.row), median: `${(entry.median * 100).toFixed(1)}%` })),
      note: QUERY_CTR_NOTE,
    },
    brand,
    brandMissing: brands.length === 0 ? BRAND_MISSING : null,
    targets,
    notes,
  };
}

/**
 * What one import says, for the report.
 * @param {SearchEntry} entry
 * @param {Map<string, number>} findingsByUrl  Findings of the run per page address.
 * @param {Map<string, string[]>} snippetFindings  Titles of the run's title and description findings per page address.
 */
function viewSource({ data, match, terms }, findingsByUrl, snippetFindings) {
  const name = SOURCE_NAMES[data.source];
  const addresses = new Map([...match.byUrl.entries()].map(([address, row]) => [row, address]));
  const period = data.period === null ? null : `${data.period.start} to ${data.period.end}`;
  let periodText = 'The file does not say which dates it covers.';
  if (data.period !== null) periodText = data.period.from === 'file' ? `${period}, from the export's table of dates.` : `${period}, as stated when the file was imported.`;
  const totalsNote = data.totals.from === 'dates'
    ? 'Totals are the sums of the export\'s table of dates; the average position is weighted by impressions.'
    : `Totals are the sums of the ${plural(data.pages.length, 'page')} in the export, which can be less than the site's own totals; the average position is weighted by impressions.`;
  const matchText = match.against === 'crawl'
    ? `${match.matched} of ${plural(match.imported, 'page')} in the export were crawled in this audit; ${plural(/** @type {number} */ (match.crawledWithout), 'indexable crawled page')} ${match.crawledWithout === 1 ? 'is' : 'are'} not in the export.`
    : `The crawl behind this audit is no longer stored, so the export was matched with the pages that have findings: ${match.matched} of ${plural(match.imported, 'page')} in the export have findings in this audit.`;
  /** @type {string[]} */
  const notes = [];
  if (match.onSiteHost === 0) notes.push('None of the pages in the export is on the audited host, so the export may be of another site or another version of its address (with or without www, http or https).');
  if (data.source === 'google_search_console' && data.pages.length + data.counts.skipped_pages >= 1000) {
    notes.push('Search Console exports at most 1,000 rows of a table, so pages beyond them are not in the file and count as having no impressions.');
  }
  const over = clicksOverImpressions(data);
  if (over > 0) notes.push(`The export gives ${plural(over, 'page')} more clicks than impressions, so ${over === 1 ? 'its' : 'their'} click-through rate is over 100%; the figures are shown as the export states them.`);
  if (data.source === 'google_search_console' && data.queries.length === 0) {
    notes.push('This import has no table of queries, so no searches are shown. Search Console\'s CSV zip and Excel file have one; import one of them (again) to see the searches.');
  }
  if (data.counts.skipped_pages > 0) notes.push(`${plural(data.counts.skipped_pages, 'row')} of the table of pages had an address Seekwide cannot use and ${data.counts.skipped_pages === 1 ? 'was' : 'were'} left out.`);
  return {
    name,
    report: REPORT_NAMES[data.source],
    file: clip(data.file.path, 300),
    imported: dayText(data.imported_at),
    period,
    periodText,
    filters: data.filters.map((filter) => ({ name: filter.name, value: filter.value })),
    figures: [
      { label: 'Clicks', value: formatCount(data.totals.clicks) },
      { label: 'Impressions', value: formatCount(data.totals.impressions) },
      { label: 'CTR', value: ctrText(data.totals.clicks, data.totals.impressions) },
      { label: 'Average position', value: positionText(data.totals.position) },
    ],
    totalsNote,
    matchText,
    notes,
    clickThrough: lowClickThrough(data, (page) => addresses.get(page) ?? page.url, snippetFindings),
    queries: viewQueries(data, terms),
    topPages: data.pages.slice(0, TOP_PAGES).map((page) => {
      const address = addresses.get(page) ?? page.url;
      // A crawled page without findings has 0; a page the audit does not have is "not crawled" (or unknown without the crawl).
      let found = match.against === 'crawl' ? 'Not crawled' : '—';
      if (findingsByUrl.has(address)) found = String(findingsByUrl.get(address));
      else if (match.against === 'crawl' && match.audited.has(address)) found = '0';
      return {
        url: page.url,
        clicks: formatCount(page.clicks),
        impressions: formatCount(page.impressions),
        ctr: ctrText(page.clicks, page.impressions),
        position: positionText(page.position),
        findings: found,
      };
    }),
  };
}

/**
 * The search performance section; null without imported data.
 * @param {SearchEntry[]} entries
 * @param {FindingView[]} findings
 */
export function viewSearch(entries, findings) {
  if (entries.length === 0) return null;
  /** @type {Map<string, number>} */
  const findingsByUrl = new Map();
  /** @type {Map<string, string[]>} */
  const snippetFindings = new Map();
  for (const finding of findings) {
    if (finding.url === null) continue;
    findingsByUrl.set(finding.url, (findingsByUrl.get(finding.url) ?? 0) + 1);
    if (!SNIPPET_CHECKS.test(finding.checkId)) continue;
    const list = snippetFindings.get(finding.url) ?? [];
    if (!list.includes(finding.title)) list.push(finding.title);
    snippetFindings.set(finding.url, list);
  }
  return {
    sources: entries.map((entry) => viewSource(entry, findingsByUrl, snippetFindings)),
    supplied: 'These numbers come from export files the user downloaded and imported. Seekwide did not measure them and does not check them against the search engines.',
    orderNote: SEARCH_ORDER_NOTE,
  };
}

/**
 * The Search visibility layer of the report when imported data fills it.
 * @param {SearchEntry[]} entries
 */
export function searchLayer(entries) {
  const sources = entries.map(({ data }) => `${SOURCE_NAMES[data.source]}${data.period ? ` (${data.period.start} to ${data.period.end})` : ''}`);
  return {
    name: 'Search visibility',
    measured: true,
    status: 'Imported data',
    text: `Clicks, impressions, click-through rate and average position from ${sources.join(' and ')}. The values are in the Search performance section.`,
    detail: 'Supplied by the user as an export file; not measured by Seekwide.',
  };
}

/**
 * Order groups of findings by the impressions of their pages within each
 * severity, and the findings of a group the same way. Without imported data
 * the order is kept and every `traffic` is null.
 *
 * Guarantees: deterministic; a group keeps its severity rank, and groups with
 * the same impressions keep the order they came in (impact, effort, check id);
 * findings with the same impressions keep theirs. Each group gets `traffic`
 * (its distinct pages added up, the whole site counted once for a finding with
 * no page) and each finding `traffic`, summed over the imports.
 * @template {{severity: string, findings: FindingView[]}} G
 * @param {G[]} groups  In report order.
 * @param {SearchEntry[]} entries
 * @returns {(G & {traffic: Traffic|null, findings: (FindingView & {traffic: Traffic|null})[]})[]}
 */
export function prioritize(groups, entries) {
  if (entries.length === 0) return groups.map((group) => ({ ...group, traffic: null, findings: group.findings.map((finding) => ({ ...finding, traffic: null })) }));
  /** @param {string|null} url @returns {Traffic} */
  const traffic = (url) => entries.reduce((sum, { data, match }) => {
    const one = trafficOf(match, data, url);
    return { impressions: sum.impressions + one.impressions, clicks: sum.clicks + one.clicks };
  }, { impressions: 0, clicks: 0 });
  const ranked = groups.map((group, index) => {
    const findings = group.findings.map((finding, order) => ({ finding: { ...finding, traffic: traffic(finding.url) }, order }));
    findings.sort((a, b) => b.finding.traffic.impressions - a.finding.traffic.impressions || a.order - b.order);
    const pages = [...new Set(group.findings.map((finding) => finding.url))].map(traffic);
    const total = pages.reduce((sum, one) => ({ impressions: sum.impressions + one.impressions, clicks: sum.clicks + one.clicks }), { impressions: 0, clicks: 0 });
    return { group: { ...group, traffic: /** @type {Traffic|null} */ (total), findings: findings.map((entry) => entry.finding) }, index };
  });
  ranked.sort((a, b) =>
    SEVERITIES.indexOf(a.group.severity) - SEVERITIES.indexOf(b.group.severity) ||
    /** @type {Traffic} */ (b.group.traffic).impressions - /** @type {Traffic} */ (a.group.traffic).impressions ||
    a.index - b.index);
  return ranked.map((entry) => entry.group);
}

/**
 * "12,345 impressions and 678 clicks" for a group or a finding with search data.
 * @param {Traffic} traffic
 * @returns {string}
 */
export function trafficText(traffic) {
  return `${formatCount(traffic.impressions)} ${traffic.impressions === 1 ? 'impression' : 'impressions'} and ${formatCount(traffic.clicks)} ${traffic.clicks === 1 ? 'click' : 'clicks'}`;
}
