/** @import { Run } from '../types.js' */

import { allChecks } from '../checks/registry.js';
import { COUNTED_SCORES, SEVERITIES } from '../config.js';
import { clip } from '../util/strings.js';
import { CONFIDENCE_NOTE, FIXES_NOTE, FIX_OUTCOME_LABELS, KIND_NOTES, RATING_LABELS, SCORE_NOTE, SEVERITY_LABELS, SUGGESTIONS_NOTE, SUMMARY_NOTE } from './copy.js';
import { html, raw, safeHttpUrl } from './escape.js';
import { moduleLabel, plural } from './facts.js';
import { affectedText, confidenceText } from './findings.js';
import { CSS } from './html-css.js';
import { buildReport } from './model.js';
import { CTR_NONE, CTR_TOO_FEW, QUERY_CTR_NONE, QUERY_CTR_TOO_FEW, trafficText } from './search.js';
import { OBSERVED_NOTE } from './observations.js';

/** @typedef {ReturnType<typeof buildReport>} Report */
/** @typedef {Report['groups'][number]} Group */
/** @typedef {Group['shown'][number]} Finding */
/** @typedef {ReturnType<typeof html>} Html */

const CSP = "default-src 'none'; img-src data:; style-src 'unsafe-inline'";
const LARGE_FIXES = 3;
/** A check found on several pages is shown as a table when each row needs at most this many columns besides the page and source. */
const TABLE_COLUMNS = 2;
const SEVERITY_ORDER = /** @type {string[]} */ (SEVERITIES);

/** @type {Map<string, string>|null} */
let scoreGroups = null;

/**
 * The score a check counts toward, when it is not its module's (`score_group`):
 * findings are shown under the same score as the tile that counts them. A check
 * this version does not know, from an older run, stays with its module.
 * @param {string} checkId
 * @param {string} module
 */
function scoreKey(checkId, module) {
  scoreGroups ??= new Map(allChecks().filter((check) => check.score_group).map((check) => [check.id, /** @type {string} */ (check.score_group)]));
  // A finding of an older run may have no module: its check id names it ("seo.title.missing").
  return scoreGroups.get(checkId) ?? (module || checkId.split('.')[0]);
}

/**
 * An id for an anchor, from a key that may hold anything: kept when it starts
 * with a letter and is made of safe characters, else replaced by its index
 * after a second hyphen ("c--3"), which no kept key can produce.
 * @param {string} prefix
 * @param {string} key
 * @param {number} index
 */
const anchor = (prefix, key, index) => (/^[a-z][a-z0-9_.-]{0,79}$/i.test(key) ? `${prefix}-${key}` : `${prefix}--${index}`);

/** @param {string} key @returns {string} A module's name, never empty. */
const moduleName = (key) => moduleLabel(key) || 'Other';

/**
 * A URL as a link when it is http or https, and as plain text otherwise.
 * @param {string} url
 */
function urlHtml(url) {
  const href = safeHttpUrl(url);
  const label = clip(url, 300);
  return href === null ? html`<span class="u">${label}</span>` : html`<a class="u" href="${href}" rel="noopener noreferrer nofollow">${label}</a>`;
}

/** @param {string} url */
function docLink(url) {
  const href = safeHttpUrl(url);
  return href === null ? html`Documentation: <span class="u">${clip(url, 300)}</span>` : html`<a class="doc" href="${href}" rel="noopener noreferrer nofollow">Documentation</a>`;
}

/** @param {string} severity */
const sevLabel = (severity) => SEVERITY_LABELS[/** @type {keyof typeof SEVERITY_LABELS} */ (severity)];

/** @param {string} severity A member of SEVERITIES (the model guarantees it). */
const icon = (severity) => html`<svg class="ic" aria-hidden="true"><use href="#i-${severity}"/></svg>`;

/** @param {string} severity @param {string} label */
const chip = (severity, label) => html`<span class="chip s-${severity}">${icon(severity)}${label}</span>`;

/** @param {Group} g */
const conf = (g) => html`<span class="conf ${g.confidence}">${confidenceText(g)}</span>`;

/** @param {number|null} value */
const scoreText = (value) => (value === null ? 'n/a' : String(value));

/** @param {Html} table @returns {Html} A table in a wrapper that scrolls sideways on a narrow screen. */
const tw = (table) => html`<div class="tw">${table}</div>`;

/** A figure whose value is longer than this (a period, "2026-10 to 2026-11") is set smaller, and wraps between words only. */
const LONG_FIGURE = 12;
/** A number ("1,234,567,890", "12.5 %") keeps the full size whatever its length: it has no words to wrap between. */
const NUMBER = /^[\d.,%+\- ]+$/;

/** @param {string} value @returns {Html} The words of a long figure, each kept on one line ("2026-11-15" never breaks at a hyphen). */
const figureWords = (value) => html`${value.split(' ').map((word, i) => html`${i > 0 ? ' ' : ''}${word.length <= LONG_FIGURE ? html`<span class="w">${word}</span>` : word}`)}`;

/** @param {{label: string, value: string}[]} figures */
const figs = (figures) => html`<div class="figs">${figures.map((f) => html`<div class="fig">${f.value.length > LONG_FIGURE && !NUMBER.test(f.value) ? html`<b class="lg">${figureWords(f.value)}</b>` : html`<b>${f.value}</b>`}<span>${f.label}</span></div>`)}</div>`;

/** @param {string[]} items */
const notes = (items) => (items.length > 0 ? html`<ul class="meta-p">${items.map((note) => html`<li>${note}</li>`)}</ul>` : '');

/** @param {Group[]} groups @returns {number} The findings of the groups. */
const findingCount = (groups) => groups.reduce((sum, g) => sum + g.count, 0);

/** @param {Group[]} groups @returns {{severity: string, count: number}[]} Findings per severity, most severe first. */
function severityCounts(groups) {
  return SEVERITY_ORDER.map((severity) => ({ severity, count: findingCount(groups.filter((g) => g.severity === severity)) })).filter((c) => c.count > 0);
}

/** @param {Group[]} groups */
function sevChips(groups) {
  const counts = severityCounts(groups);
  return counts.length === 0 ? html`<span class="none">No findings</span>` : html`<span class="sevs">${counts.map((c) => chip(c.severity, `${c.count} ${c.severity}`))}</span>`;
}

/** @param {Group} g @returns {string} How many distinct pages the check found something on, or "Whole site". */
function pagesText(g) {
  const pages = new Set(g.findings.map((f) => f.url).filter((url) => url !== null)).size;
  return pages === 0 ? 'Whole site' : plural(pages, 'page');
}

/**
 * The findings, grouped by the score they count toward: modules in the order
 * of their most urgent check, and in each the checks in report order.
 * @param {Report} r
 */
function byModule(r) {
  /** @type {Map<string, Group[]>} */
  const modules = new Map();
  for (const g of r.groups) {
    const key = scoreKey(g.checkId, g.module);
    const list = modules.get(key);
    if (list) list.push(g);
    else modules.set(key, [g]);
  }
  return [...modules].map(([key, groups], index) => ({ key, id: anchor('m', key, index), label: moduleName(key), groups, score: r.scores.find((s) => s.module === key) ?? null }));
}

/** @typedef {ReturnType<typeof byModule>[number]} Module */

/** @param {Report} r @param {Group} g @returns {string} The anchor of a check's row in the findings. */
function checkAnchor(r, g) {
  return anchor('c', g.checkId, r.groups.indexOf(g));
}

const SPRITE = html`<svg class="sprite" aria-hidden="true">
<symbol id="i-critical" viewBox="0 0 16 16"><path d="M5 1h6l4 4v6l-4 4H5l-4-4V5z"/><path class="x" d="M8 4.5v4.2M8 11.2v.3"/></symbol>
<symbol id="i-high" viewBox="0 0 16 16"><path d="M8 1.2 15.3 14.3H.7z"/><path class="x" d="M8 6v3.6M8 11.9v.2"/></symbol>
<symbol id="i-medium" viewBox="0 0 16 16"><path d="M8 1.3 14.7 8 8 14.7 1.3 8z"/></symbol>
<symbol id="i-low" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.2"/></symbol>
<symbol id="i-info" viewBox="0 0 16 16"><circle class="o" cx="8" cy="8" r="6.2"/><path class="i" d="M8 7.2v4M8 4.9v.2"/></symbol>
<symbol id="i-chev" viewBox="0 0 16 16"><path class="c" d="M6 3.5 10.5 8 6 12.5"/></symbol>
</svg>`;

/** @param {Report} r */
function titleBlock(r) {
  return html`<header class="top"><div class="top-in">
${r.logo || r.brand ? html`<div class="brand">${r.logo ? html`<img src="${r.logo}" alt="${r.brand}">` : ''}${r.brand ? html`<span>Prepared by ${r.brand}</span>` : ''}</div>` : ''}
<div><p class="eyebrow">Website audit</p><h1>${r.title}</h1><p class="site">Site ${urlHtml(r.startUrl)}</p></div>
<p class="stamp"><b>${r.date.long}</b>${plural(r.pagesCrawled, 'page')} crawled</p>
</div></header>`;
}

/** @param {string} value @returns {Html} "133 of 155" with the "of 155" small. */
function figureValue(value) {
  const match = /^(\S+) (of .+)$/.exec(value);
  return match ? html`${match[1]} <small>${match[2]}</small>` : html`${value}`;
}

/**
 * The scope rows that say the crawl did not see the whole site, repeated next
 * to the summary so a written summary cannot hide them.
 * @param {Report} r
 */
function crawlWarning(r) {
  const rows = r.scope.filter((row) =>
    (row.label === 'Blocked' && row.value !== 'No.') || ((row.label === 'Page limit reached' || row.label === 'Time limit reached') && row.value.startsWith('Yes')) || row.label === 'Pages not read');
  if (rows.length === 0) return '';
  return html`<div class="warn"><strong>Scope and limits</strong><ul>${rows.map((row) => html`<li>${row.label}: ${row.value}</li>`)}</ul><a href="#scope">Scope and limits</a></div>`;
}

/** @param {Report} r */
function summary(r) {
  return html`<section id="summary"><h2>At a glance</h2>
<div class="glance"><div class="panel pad summary">
${r.summary.written ? html`<p class="tag">${SUMMARY_NOTE}</p>` : ''}
${r.summary.paragraphs.map((p) => html`<p>${p}</p>`)}
</div>
<div class="kpis"><p class="cap">Measured in this run</p>${r.figures.map((f, i) => html`<div class="panel kpi${i === 2 ? ' hl' : ''}"><b>${figureValue(f.value)}</b><span>${f.label}</span></div>`)}</div>
</div>${crawlWarning(r)}
</section>`;
}

/** @param {number} percent 0 to 100 @param {string} label */
function ring(percent, label) {
  return html`<svg class="ring" viewBox="0 0 64 64" aria-hidden="true"><circle class="bg" cx="32" cy="32" r="26"/>${percent > 0 ? html`<circle class="fg" cx="32" cy="32" r="26" pathLength="100" stroke-dasharray="${percent} 100"/>` : ''}<text x="32" y="${label.length > 3 ? 36 : 39}">${label}</text></svg>`;
}

/** @param {Report['scores'][number]} s */
function coverage(s) {
  const percent = Math.round(s.coverage * 100);
  return html`<div class="cov"><span class="bar"><i style="width:${percent}%"></i></span>Coverage <b>${percent}%</b> &middot; ${s.checksRun} of ${plural(s.checksTotal, 'check')}${s.checksSkipped > 0 ? ` (${s.checksSkipped} skipped)` : ''}</div>`;
}

/** @param {Report['scores'][number]} s @returns {string} What kind of result a tile shows. */
function kindText(s) {
  const counted = Object.hasOwn(COUNTED_SCORES, s.module);
  if (s.score !== null) return `${s.score} / 100${Object.hasOwn(KIND_NOTES, s.module) ? ` · ${KIND_NOTES[/** @type {keyof typeof KIND_NOTES} */ (s.module)]}` : ''}`;
  if (counted) return 'A count, not a score';
  return s.checksRun === 0 ? 'Not run' : 'No score';
}

/** @param {Report} r @param {Module[]} modules */
function scores(r, modules) {
  if (r.scores.length === 0) return html`<section id="scores"><h2>Scores</h2><p class="panel pad">No module was scored.</p></section>`;
  const tiles = r.scores.map((s) => {
    const mod = modules.find((m) => m.key === s.module) ?? null;
    const name = mod === null ? html`${s.label}` : html`<a href="#${mod.id}">${s.label}</a>`;
    const head = (/** @type {Html} */ picture) => html`<div class="tile-h">${picture}<div><h3>${name}</h3><div class="kind">${kindText(s)}</div></div></div>`;
    const counts = mod === null ? html`<span class="none">No findings</span>` : sevChips(mod.groups);
    if (s.score !== null) return html`<div class="panel tile">${head(ring(s.score, String(s.score)))}${coverage(s)}${counts}</div>`;
    if (s.counted !== null) {
      const c = s.count;
      const picture = c !== null && c.of > 0 && c.of <= 12
        ? html`<div class="pips" aria-hidden="true">${Array.from({ length: c.of }, (_, i) => html`<i${i < c.passed ? '' : raw(' class="off"')}></i>`)}</div>`
        : ring(0, c === null ? '' : `${c.passed}/${c.of}`);
      return html`<div class="panel tile">${head(picture)}<p class="reason">${s.counted}</p>${coverage(s)}${counts}</div>`;
    }
    const label = s.checksRun === 0 ? 'Not run' : 'No score';
    return html`<div class="panel tile ns">${head(ring(0, label))}${s.note ? html`<p class="reason">${s.note}</p>` : ''}${coverage(s)}${counts}</div>`;
  });
  return html`<section id="scores"><h2>Scores</h2><div class="tiles">${tiles}</div><p class="small">${SCORE_NOTE}</p></section>`;
}

/** @param {Report} r */
function topFixes(r) {
  if (r.topFixes.length === 0) return html`<section id="top-fixes"><h2>Top fixes</h2><p class="panel pad">No findings. Every check that ran passed.</p></section>`;
  const rank = (/** @type {number} */ i) => String(i + 1).padStart(2, '0');
  const traffic = (/** @type {Group} */ g) => (g.traffic !== null ? `Search data: ${trafficText(g.traffic)} on the affected pages` : '');
  const large = r.topFixes.slice(0, LARGE_FIXES).map((g, i) => html`<article class="panel fix t-${g.severity}">
<div class="badges"><span class="rk">${rank(i)}</span>${chip(g.severity, sevLabel(g.severity))}${conf(g)}</div>
<h3><a href="#${checkAnchor(r, g)}">${g.title}</a></h3>
${g.recommendation ? html`<p><strong>What to do:</strong> ${g.recommendation}</p>` : ''}
<div class="where"><p>${affectedText(g)}${traffic(g) ? html` &middot; ${traffic(g)}` : ''}</p>
${g.examples.length > 0 ? html`<p>Examples: ${g.examples.map((url, n) => html`${n > 0 ? html`<br>` : ''}${urlHtml(url)}`)}</p>` : ''}
<p><code>${g.checkId}</code>${g.docRef ? html` &middot; ${docLink(g.docRef)}` : ''}</p></div>
</article>`);
  const rest = r.topFixes.slice(LARGE_FIXES).map((g, i) => html`<li><span class="rk">${rank(i + LARGE_FIXES)}</span><span><a href="#${checkAnchor(r, g)}">${g.title}</a>${g.recommendation ? html`<span class="do"><strong>What to do:</strong> ${g.recommendation}</span>` : ''}<span class="fn">${affectedText(g)}${traffic(g) ? ` · ${traffic(g)}` : ''}</span></span><span class="badges">${chip(g.severity, sevLabel(g.severity))}${conf(g)}</span></li>`);
  return html`<section id="top-fixes"><h2>Top fixes</h2><p class="lede">${CONFIDENCE_NOTE}</p>
<div class="fixes">${large}</div>${rest.length > 0 ? html`<ol class="panel more" start="${LARGE_FIXES + 1}">${rest}</ol>` : ''}
</section>`;
}

/** @param {Finding} f */
function sourceHtml(f) {
  if (f.source === null) return '';
  const { file, line, route } = f.source;
  return html`<code class="p">${line === null ? file : `${file}:${line}`}</code>${route === null ? '' : html` <span class="k">Route</span><code class="p">${route}</code>`}`;
}

/** @param {Finding} f */
const showsTraffic = (f) => Boolean(f.traffic && f.url !== null && f.traffic.impressions + f.traffic.clicks > 0);

/** @param {string[]} related */
function alsoHtml(related) {
  const rest = related.length - 3;
  return html`${related.slice(0, 3).map((url) => html`${urlHtml(url)} `)}${rest > 0 ? `+${rest} more` : ''}`;
}

/** @param {Finding['evidence']} parts Evidence shown as a detail sentence and observed and expected side by side. */
function evidenceHtml(parts) {
  const texts = parts.filter((p) => p.kind === 'text');
  const codes = parts.filter((p) => p.kind === 'code');
  return html`${texts.map((p) => html`<p class="found">${p.label === 'Detail' ? '' : html`<span class="k">${p.label}</span>`}${p.value}</p>`)}${codes.length > 0 ? html`<div class="oe">${codes.map((p) => html`<div><span class="k">${p.label}</span><code>${p.value}</code></div>`)}</div>` : ''}`;
}

/**
 * Where a finding is in the page, and what else the reports say about it.
 * @param {Finding} f
 * @param {{selector?: boolean, line?: boolean}} [skip]
 */
function locHtml(f, skip = {}) {
  const items = [];
  if (f.selector && !skip.selector) items.push(html`<span><span class="k">Selector</span><code>${f.selector}</code></span>`);
  if (f.line !== null && !skip.line) items.push(html`<span><span class="k">Line</span>${f.line}</span>`);
  if (showsTraffic(f)) items.push(html`<span><span class="k">Search data</span>${trafficText(/** @type {NonNullable<Finding['traffic']>} */ (f.traffic))}</span>`);
  if (f.related.length > 0) items.push(html`<span><span class="k">Also</span>${alsoHtml(f.related)}</span>`);
  return items.length > 0 ? html`<div class="loc">${items}</div>` : '';
}

/** @param {Finding} f One finding: its page and source, the detail, observed and expected, and where in the page. */
function hit(f) {
  return html`<div class="hit"><div class="hit-h">${f.url === null ? html`<span class="u">Whole site</span>` : urlHtml(f.url)}${f.source === null ? '' : html`<span class="src">Source ${sourceHtml(f)}</span>`}</div>
${evidenceHtml(f.evidence)}${locHtml(f)}</div>`;
}

/** @param {Finding} f @param {string} label */
const partOf = (f, label) => f.evidence.find((p) => p.label === label);

/**
 * What every finding of a check has in common, decided over all its findings,
 * shown or not, so a value that differs on a page left out is never called the same.
 * @param {Finding[]} all
 */
function commonEvidence(all) {
  const [first] = all;
  const labels = ['Observed', 'Expected', 'Detail', 'Limit'].filter((label) => all.some((f) => partOf(f, label)));
  const shared = labels.filter((label) => all.every((f) => partOf(f, label)?.value === partOf(first, label)?.value));
  return {
    first,
    shared,
    differing: labels.filter((label) => !shared.includes(label)),
    sameSelector: first.selector !== null && all.every((f) => f.selector === first.selector),
    sameLine: first.line !== null && all.every((f) => f.line === first.line),
  };
}

/** @param {ReturnType<typeof commonEvidence>} common */
function sharedBlock({ first, shared, sameSelector, sameLine }) {
  const parts = first.evidence.filter((p) => shared.includes(p.label));
  const loc = [];
  if (sameSelector) loc.push(html`<span><span class="k">Selector</span><code>${first.selector}</code></span>`);
  if (sameLine) loc.push(html`<span><span class="k">Line</span>${first.line}</span>`);
  if (parts.length === 0 && loc.length === 0) return '';
  return html`<div class="shared"><p class="mf">Same evidence on every page:</p>${evidenceHtml(parts)}${loc.length > 0 ? html`<div class="loc">${loc}</div>` : ''}</div>`;
}

/**
 * A check found on several pages: the evidence every page shares, once, then a
 * table of the shown pages and source files with what differs; or a box per
 * page when too much differs to fit a table.
 * @param {Group} g
 */
function manyPages(g) {
  const { shown } = g;
  const common = commonEvidence(g.findings);
  const dash = html`&mdash;`;
  /** @type {{head: string, cell: (f: Finding) => Html}[]} */
  const columns = [
    ...common.differing.map((label) => ({ head: label, cell: (/** @type {Finding} */ f) => { const p = partOf(f, label); return p === undefined ? dash : p.kind === 'code' ? html`<code class="p">${p.value}</code>` : html`${p.value}`; } })),
    ...(!common.sameSelector && shown.some((f) => f.selector) ? [{ head: 'Selector', cell: (/** @type {Finding} */ f) => (f.selector ? html`<code>${f.selector}</code>` : dash) }] : []),
    ...(!common.sameLine && shown.some((f) => f.line !== null) ? [{ head: 'Line', cell: (/** @type {Finding} */ f) => (f.line === null ? dash : html`${f.line}`) }] : []),
    ...(shown.some(showsTraffic) ? [{ head: 'Search data', cell: (/** @type {Finding} */ f) => (showsTraffic(f) ? html`${trafficText(/** @type {NonNullable<Finding['traffic']>} */ (f.traffic))}` : dash) }] : []),
    ...(shown.some((f) => f.related.length > 0) ? [{ head: 'Also', cell: (/** @type {Finding} */ f) => (f.related.length > 0 ? alsoHtml(f.related) : dash) }] : []),
  ];
  if (columns.length > TABLE_COLUMNS) return html`${shown.map(hit)}`;
  const withSource = shown.some((f) => f.source !== null);
  const table = html`<table class="pages"><thead><tr><th scope="col">Page</th>${withSource ? html`<th scope="col">Source</th>` : ''}${columns.map((c) => html`<th scope="col">${c.head}</th>`)}</tr></thead><tbody>${shown.map((f) => html`<tr><td>${f.url === null ? 'Whole site' : urlHtml(f.url)}</td>${withSource ? html`<td>${f.source === null ? dash : sourceHtml(f)}</td>` : ''}${columns.map((c) => html`<td>${c.cell(f)}</td>`)}</tr>`)}</tbody></table>`;
  return html`${sharedBlock(common)}${tw(table)}`;
}

/** @param {Finding[]} shown The Wordfence records of the shown findings, whole and each with its link. */
function recordsHtml(shown) {
  return html`${shown.filter((f) => f.records.length > 0).map((f) => html`<div class="wf"><p class="mf">Wordfence records for ${f.selector ? html`<code>${f.selector}</code>` : 'this finding'}:</p>
<ul>${f.records.map((record) => html`<li><a href="${record.link}" rel="noopener noreferrer nofollow">${record.title}</a>${[record.cve, record.cvss === null ? null : `CVSS ${record.cvss}`,
    record.affected ? `affected ${record.affected}` : null, record.patched ? `patched: ${record.patched}` : null].filter((part) => part !== null).map((part) => html` · ${part}`)}</li>`)}</ul></div>`)}`;
}

/** @param {Report} r @param {Group} g One check: a row that opens into its card. Info rows start closed. */
function checkRow(r, g) {
  const evidence = html`${g.shown.length === 1 ? hit(g.shown[0]) : manyPages(g)}${recordsHtml(g.shown)}`;
  return html`<details class="f" id="${checkAnchor(r, g)}"${g.severity === 'info' ? '' : raw(' open')}>
<summary>${chip(g.severity, sevLabel(g.severity))}<span class="ft">${g.title}</span>${conf(g)}<span class="fn">${pagesText(g)}</span><svg class="ic chev" aria-hidden="true"><use href="#i-chev"/></svg></summary>
<div class="card">${g.recommendation ? html`<div class="dobox"><p><span class="k">What to do</span>${g.recommendation}</p></div>` : ''}
${evidence}${g.more > 0 ? html`<p class="mf">+${g.more} more ${g.more === 1 ? 'finding' : 'findings'} not shown.</p>` : ''}
<p class="meta"><code>${g.checkId}</code><span>${affectedText(g)}</span>${g.docRef ? html`<span>${docLink(g.docRef)}</span>` : ''}</p></div>
</details>`;
}

/** @param {Report['scores'][number]|null} s */
function moduleResult(s) {
  if (s === null) return '';
  const result = s.score !== null ? html`<span class="sc">${s.score}<small> / 100</small></span>` : html`<span class="sc t">${s.counted ?? s.note ?? 'No score'}</span>`;
  return html`${result}<span class="cv">Coverage ${Math.round(s.coverage * 100)}% &middot; ${s.checksRun} of ${plural(s.checksTotal, 'check')}</span>`;
}

/** @param {Report} r @param {Module[]} modules */
function allFindings(r, modules) {
  if (r.groups.length === 0) return html`<section id="findings"><h2>All findings by module</h2><p class="panel pad">No findings.</p></section>`;
  const total = findingCount(r.groups);
  const panels = modules.map((m) => {
    const bands = SEVERITY_ORDER.map((severity) => {
      const groups = m.groups.filter((g) => g.severity === severity);
      if (groups.length === 0) return '';
      const findings = findingCount(groups);
      return html`<h4 class="band b-${severity}">${icon(severity)}${sevLabel(severity)} <span class="x">&middot; ${plural(groups.length, 'check')}, ${plural(findings, 'finding')}${severity === 'info' ? ' · informational checks do not change a score' : ''}</span></h4>
${severity === 'info' ? html`<p class="pnote">Info rows are closed. This browser prints only their summary lines; open a row before printing to include its evidence.</p>` : ''}${groups.map((g) => checkRow(r, g))}`;
    });
    return html`<div class="panel mod" id="${m.id}"><div class="mod-h"><h3>${m.label}</h3>${moduleResult(m.score)}${sevChips(m.groups)}</div>${bands}</div>`;
  });
  return html`<section id="findings"><h2>All findings by module</h2><p class="lede">${plural(total, 'finding')} in ${plural(r.groups.length, 'check')}. Each row opens into its evidence; Info rows start closed.</p>${panels}</section>`;
}

/** @param {Report} r */
function scope(r) {
  return html`<section id="scope"><h2>Scope and limits</h2><div class="panel pad">
<dl>${r.scope.map((row) => html`<dt>${row.label}</dt><dd>${row.code ? html`<code>${row.value}</code>` : row.value}</dd>`)}</dl>
</div></section>`;
}

/** @param {Report} r */
function fixes(r) {
  const f = r.fixes;
  if (f === null) return '';
  const rows = f.rows.map((row) => html`<tr><td><strong>${FIX_OUTCOME_LABELS[row.outcome]}</strong></td><td>${row.title} (<code>${row.checkId}</code>)</td><td>${row.url === null ? 'Whole site' : urlHtml(row.url)}</td><td>${row.file === null ? '—' : html`<code class="p">${row.file}</code>`}</td><td>${row.detail}${row.replacedBy.length > 0 ? html` Now reported: ${row.replacedBy.join('; ')}.` : ''}</td></tr>`);
  return html`<section id="fixes"><h2>Fixes verified in this run</h2><div class="panel pad">
<p>${f.summary} Compared with run <code>${f.baseRunId}</code>.</p>
<p class="note">${FIXES_NOTE}</p>
${tw(html`<table><thead><tr><th scope="col">Result</th><th scope="col">Finding</th><th scope="col">Page</th><th scope="col">Source file</th><th scope="col">What the re-audit found</th></tr></thead><tbody>${rows}</tbody></table>`)}
${f.more > 0 ? html`<p>+${f.more} more not shown.</p>` : ''}
${f.notes.length > 0 ? html`<div class="warn"><strong>Caveats</strong><ul>${f.notes.map((note) => html`<li>${note}</li>`)}</ul></div>` : ''}
</div></section>`;
}

/** @param {Report} r */
function layers(r) {
  return html`<section id="layers"><h2>Status by layer</h2>
<div class="layers">${r.layers.map((layer) => html`<div class="panel layer${layer.measured ? ' on' : ''}">
<h3>${layer.name}</h3><span class="pill">${layer.status}</span>
<p>${layer.text}</p>${layer.detail === null ? '' : html`<p class="src">${layer.detail}</p>`}
</div>`)}</div>
</section>`;
}

/** @param {Report} r */
function vitals(r) {
  const v = r.vitals;
  if (v === null) return '';
  const rows = v.rows.map((row) => html`<tr><td>${row.url === null ? row.label : urlHtml(row.url)}<br><span class="meta-p">${row.why}</span></td>${row.cells.map((cell) =>
    cell === null ? html`<td class="n">&mdash;</td>` : html`<td class="n">${cell.value}<br><span class="rt rt-${cell.rating === 'needs improvement' ? 'mid' : cell.rating}">${RATING_LABELS[cell.rating]}</span></td>`)}</tr>`);
  return html`<section id="core-web-vitals"><h2>Core Web Vitals</h2><div class="panel pad">
<dl>${v.sources.map((source) => html`<dt>${source.label}</dt><dd>${source.value}</dd>`)}</dl>
${rows.length > 0 ? html`${tw(html`<table class="cwv"><thead><tr><th scope="col">Page</th>${v.columns.map((label) => html`<th scope="col" class="n">${label}</th>`)}</tr></thead><tbody>${rows}</tbody></table>`)}<p class="meta-p">${v.legend}</p>` : ''}
${notes(v.notes)}
</div></section>`;
}

/** @param {Report} r */
function aiSection(r) {
  const a = r.ai;
  if (a === null) return '';
  const rows = a.matrix.map((row) => html`<tr><td><code>${row.token}</code>${row.counted ? ' (counted)' : ''}</td><td>${row.vendor}</td><td>${row.role}</td><td><strong>${row.access}</strong></td><td>${row.robots}</td><td>${row.source === null ? '—' : html`${urlHtml(row.source)}<br><span class="meta-p">${row.verified}</span>`}</td></tr>`);
  return html`<section id="ai-readiness"><h2>AI search readiness</h2><div class="panel pad">
<p class="note">${a.statements[1]}</p>
${a.counts.length > 0 ? figs(a.counts) : ''}
<dl><dt>Stated AI policy</dt><dd>${a.policy}</dd><dt>Training preference</dt><dd>${a.training}</dd><dt>llms.txt</dt><dd>${a.llms}</dd></dl>
${rows.length > 0 ? tw(html`<table><thead><tr><th scope="col">Crawler</th><th scope="col">Vendor</th><th scope="col">Purpose</th><th scope="col">robots.txt</th><th scope="col">Vendor says</th><th scope="col">Source (verified)</th></tr></thead><tbody>${rows}</tbody></table>`) : ''}
${a.statements.filter((_, i) => i !== 1).map((statement) => html`<p class="meta-p">${statement}</p>`)}
<p class="meta-p">Crawler data verified ${a.dataDate}.</p>
<div class="warn"><strong>Check by hand</strong> (an audit from outside cannot see these)<ul>${a.manual.map((item) => html`<li>${item}</li>`)}</ul></div>
</div></section>`;
}

/** @param {Report} r */
function aiVisibilitySection(r) {
  const v = r.aiVisibility;
  if (v === null) return '';
  const sources = v.sources.map((source) => html`<div class="panel pad"><h3>${source.name}: ${source.report}</h3>
<dl><dt>File</dt><dd><code>${source.file}</code>, imported on ${source.imported}.</dd><dt>Period</dt><dd>${source.period}</dd></dl>
${figs(source.figures)}
${source.pages.length > 0 ? tw(html`<table><thead><tr><th scope="col">Page</th><th scope="col" class="n">${source.metric}</th></tr></thead><tbody>${source.pages.map((page) => html`<tr><td>${urlHtml(page.url)}</td><td class="n">${page.value}</td></tr>`)}</tbody></table>`) : ''}
${source.notes.map((note) => html`<p class="meta-p">${note}</p>`)}</div>`);
  return html`<section id="ai-search-performance"><h2>AI search performance (imported)</h2><p class="note">${v.supplied}</p>${sources}</section>`;
}

/** @param {Report} r */
function logsSection(r) {
  const l = r.logs;
  if (l === null) return '';
  const rows = l.rows.map((row) => html`<tr><td><code>${row.token}</code></td><td>${row.vendor}</td><td class="n">${row.requests}</td><td class="n">${row.robotsTxt}</td><td>${row.statuses}</td><td class="dt">${row.days}</td><td class="n">${row.paths}</td><td>${row.access}</td></tr>`);
  return html`<section id="server-logs"><h2>AI crawlers in the server logs (imported)</h2><p class="note">${l.supplied}</p><div class="panel pad">
<dl><dt>Files</dt><dd>${l.files}</dd><dt>Period</dt><dd>${l.period}</dd><dt>Lines</dt><dd>${l.linesText}</dd></dl>
${rows.length > 0 ? tw(html`<table><thead><tr><th scope="col">Crawler</th><th scope="col">Vendor</th><th scope="col" class="n">Requests</th><th scope="col" class="n">robots.txt requests</th><th scope="col">Statuses</th><th scope="col">Days</th><th scope="col" class="n">Distinct paths</th><th scope="col">robots.txt in this audit</th></tr></thead><tbody>${rows}</tbody></table>`) : ''}
${l.topPaths.length > 0 ? html`<h3>Most requested paths</h3><ul>${l.topPaths.map((top) => html`<li><code>${top.token}</code>: ${top.paths}</li>`)}</ul>` : ''}
${l.notes.map((note) => html`<p class="meta-p">${note}</p>`)}
</div></section>`;
}

/** @param {Report} r */
function observed(r) {
  if (r.observations === null) return '';
  return html`<section id="observed"><h2>Observed (not scored)</h2><div class="panel pad">
<p class="note">${OBSERVED_NOTE}</p>
${r.observations.map((o) => html`<h3>${o.title}</h3>
<ul>${o.lines.map((line) => html`<li>${line}</li>`)}${o.urls.length > 0 ? html`<li>Pages: ${o.urls.map((url, i) => html`${i > 0 ? ' ' : ''}${urlHtml(url)}`)}</li>` : ''}</ul>
${o.note !== null ? html`<p class="meta-p">${o.note}</p>` : ''}${o.source !== null ? html`<p class="meta-p">Source: ${urlHtml(o.source)}</p>` : ''}`)}
</div></section>`;
}

/** @param {NonNullable<Report['search']>['sources'][number]['clickThrough']} c */
function clickThrough(c) {
  if (!c.compared) return html`<h4>Click-through rate by position</h4><p>${CTR_TOO_FEW}</p>`;
  const bands = tw(html`<table><thead><tr><th scope="col">Position</th><th scope="col" class="n">Pages compared</th><th scope="col" class="n">Median CTR</th></tr></thead><tbody>${c.bands.map((band) => html`<tr><td>${band.label}</td><td class="n">${String(band.pages)}</td><td class="n">${band.median}</td></tr>`)}</tbody></table>`);
  const pages = c.listed === 0 ? html`<p>${CTR_NONE}</p>` : html`${tw(html`<table><thead><tr><th scope="col">Page</th><th scope="col" class="n">Position</th><th scope="col" class="n">Impressions</th><th scope="col" class="n">CTR</th><th scope="col" class="n">Median at that position</th><th scope="col">Title and description findings</th></tr></thead><tbody>${c.pages.map((page) => html`<tr><td>${urlHtml(page.url)}</td><td class="n">${page.position}</td><td class="n">${page.impressions}</td><td class="n">${page.ctr}</td><td class="n">${page.median}</td><td>${page.snippet.length === 0 ? '—' : page.snippet.join('; ')}</td></tr>`)}</tbody></table>`)}${c.listed > c.pages.length ? html`<p class="meta-p">${`${c.listed} pages in all; the ${c.pages.length} with the most impressions are shown.`}</p>` : ''}`;
  return html`<h4>Click-through rate by position</h4>${bands}${pages}<p class="meta-p">${c.note}</p>`;
}

/** @param {NonNullable<NonNullable<Report['search']>['sources'][number]['queries']>} q */
function queriesPart(q) {
  // A query is what someone typed: shown as code, escaped, never a link.
  /** @param {{query: string, brand: boolean}} row */
  const name = (row) => html`<code>${row.query}</code>${row.brand ? ' (brand)' : ''}`;
  const top = tw(html`<table><thead><tr><th scope="col">Query</th><th scope="col" class="n">Clicks</th><th scope="col" class="n">Impressions</th><th scope="col" class="n">CTR</th><th scope="col" class="n">Position</th></tr></thead><tbody>${q.top.map((row) => html`<tr><td>${name(row)}</td><td class="n">${row.clicks}</td><td class="n">${row.impressions}</td><td class="n">${row.ctr}</td><td class="n">${row.position}</td></tr>`)}</tbody></table>`);
  const near = q.near.listed === 0
    ? html`<p>No query with 50 or more impressions has an average position from 8 to 20.</p>`
    : html`${tw(html`<table><thead><tr><th scope="col">Query</th><th scope="col" class="n">Impressions</th><th scope="col" class="n">Clicks</th><th scope="col" class="n">Position</th></tr></thead><tbody>${q.near.rows.map((row) => html`<tr><td>${name(row)}</td><td class="n">${row.impressions}</td><td class="n">${row.clicks}</td><td class="n">${row.position}</td></tr>`)}</tbody></table>`)}${q.near.listed > q.near.rows.length ? html`<p class="meta-p">${`${q.near.listed} queries in all; the ${q.near.rows.length} with the most impressions are shown.`}</p>` : ''}`;
  const c = q.clickThrough;
  let ctr = html`<p>${QUERY_CTR_TOO_FEW}</p>`;
  if (c.compared) {
    const bands = tw(html`<table><thead><tr><th scope="col">Position</th><th scope="col" class="n">Queries compared</th><th scope="col" class="n">Median CTR</th></tr></thead><tbody>${c.bands.map((band) => html`<tr><td>${band.label}</td><td class="n">${String(band.rows)}</td><td class="n">${band.median}</td></tr>`)}</tbody></table>`);
    const rows = c.listed === 0 ? html`<p>${QUERY_CTR_NONE}</p>` : html`${tw(html`<table><thead><tr><th scope="col">Query</th><th scope="col" class="n">Position</th><th scope="col" class="n">Impressions</th><th scope="col" class="n">CTR</th><th scope="col" class="n">Median at that position</th></tr></thead><tbody>${c.rows.map((row) => html`<tr><td>${name(row)}</td><td class="n">${row.position}</td><td class="n">${row.impressions}</td><td class="n">${row.ctr}</td><td class="n">${row.median}</td></tr>`)}</tbody></table>`)}${c.listed > c.rows.length ? html`<p class="meta-p">${`${c.listed} queries in all; the ${c.rows.length} with the most impressions are shown.`}</p>` : ''}`;
    ctr = html`${bands}${rows}<p class="meta-p">${c.note}</p>`;
  }
  const brand = q.brand === null
    ? html`<p>${/** @type {string} */ (q.brandMissing)}</p>`
    : tw(html`<table><thead><tr><th scope="col"></th><th scope="col" class="n">Queries</th><th scope="col" class="n">Clicks</th><th scope="col" class="n">Impressions</th><th scope="col" class="n">CTR</th></tr></thead><tbody>${q.brand.map((row) => html`<tr><td>${row.label}</td><td class="n">${row.queries}</td><td class="n">${row.clicks}</td><td class="n">${row.impressions}</td><td class="n">${row.ctr}</td></tr>`)}</tbody></table>`);
  const targets = q.targets.length === 0 ? '' : html`<h4>Target queries from the profile</h4>${tw(html`<table><thead><tr><th scope="col">Query</th><th scope="col" class="n">Clicks</th><th scope="col" class="n">Impressions</th><th scope="col" class="n">CTR</th><th scope="col" class="n">Position</th></tr></thead><tbody>${q.targets.map((row) => html`<tr><td><code>${row.query}</code></td><td class="n">${row.found ? row.clicks : 'Not in the export'}</td><td class="n">${row.impressions}</td><td class="n">${row.ctr}</td><td class="n">${row.position}</td></tr>`)}</tbody></table>`)}`;
  return html`<h4>Searches</h4><p>${`${q.count} queries in the export, most clicks first.`}</p>${top}
<h4>Within reach: position 8 to 20</h4>${near}<p class="meta-p">${q.near.note}</p>
<h4>Click-through rate of queries by position</h4>${ctr}
<h4>Brand and other searches</h4>${brand}${targets}${notes(q.notes)}`;
}

/** @param {Report} r */
function linksSection(r) {
  const l = r.links;
  if (l === null) return '';
  const targets = l.targets === null ? '' : html`<div class="panel pad"><h3>Pages other sites link to</h3><p class="meta-p">From the file <code>${l.targets.file}</code>, imported on ${l.targets.imported}.</p>${figs(l.targets.figures)}
${tw(html`<table><thead><tr><th scope="col">Page</th><th scope="col" class="n">Incoming links</th><th scope="col" class="n">Linking sites</th><th scope="col">In this audit</th></tr></thead><tbody>${l.targets.rows.map((row) => html`<tr><td>${urlHtml(row.url)}</td><td class="n">${row.links}</td><td class="n">${row.sites}</td><td>${row.problem ? html`<b>${row.state}</b>` : row.state}</td></tr>`)}</tbody></table>`)}${notes(l.targets.notes)}</div>`;
  const latest = l.latest === null ? '' : html`<div class="panel pad"><h3>Latest links</h3><p class="meta-p">From the file <code>${l.latest.file}</code>, imported on ${l.latest.imported}.</p>${figs(l.latest.figures)}
${tw(html`<table><thead><tr><th scope="col">Linking site</th><th scope="col" class="n">Linking pages</th><th scope="col">Last crawled</th></tr></thead><tbody>${l.latest.hosts.map((host) => html`<tr><td><code class="p">${host.host}</code></td><td class="n">${host.pages}</td><td>${host.newest}</td></tr>`)}</tbody></table>`)}${notes(l.latest.notes)}</div>`;
  return html`<section id="links-from-other-sites"><h2>Links from other sites (imported)</h2><p class="note">${l.supplied}</p>${targets}${latest}</section>`;
}

/** @param {Report} r */
function reviewsSection(r) {
  const v = r.reviews;
  if (v === null) return '';
  const link = (/** @type {string|null} */ url) => {
    const href = url === null ? null : safeHttpUrl(url);
    return href === null ? '—' : html`<a href="${href}" rel="noopener noreferrer nofollow">Play Console</a>`;
  };
  const apps = v.apps.map((app) => html`<div class="panel pad"><h3><code>${app.package}</code></h3>${figs(app.figures)}
${tw(html`<table><thead><tr><th scope="col">Month</th><th scope="col" class="n">Reviews</th><th scope="col" class="n">Average stars</th><th scope="col" class="n">Replied to</th></tr></thead><tbody>${app.months.map((m) => html`<tr><td>${m.month}</td><td class="n">${m.reviews}</td><td class="n">${m.average}</td><td class="n">${m.replied}</td></tr>`)}</tbody></table>`)}
${app.unanswered.length > 0 ? html`<p class="meta-p">Newest reviews of 1 or 2 stars without a reply:</p>${tw(html`<table><thead><tr><th scope="col">Submitted</th><th scope="col" class="n">Stars</th><th scope="col">Language</th><th scope="col">Version code</th><th scope="col">Review</th></tr></thead><tbody>${app.unanswered.map((u) => html`<tr><td>${u.submitted}</td><td class="n">${u.stars}</td><td>${u.language}</td><td>${u.version}</td><td>${link(u.link)}</td></tr>`)}</tbody></table>`)}` : ''}${notes(app.notes)}</div>`);
  return html`<section id="play-reviews"><h2>Google Play reviews (imported)</h2><p class="note">${v.supplied}</p><p class="meta-p">From the file <code>${v.file}</code>, imported on ${v.imported}.</p>${apps}${notes(v.notes)}</section>`;
}

/** @param {Report} r */
function socialSection(r) {
  const v = r.social;
  if (v === null) return '';
  const platforms = v.platforms.map((p) => html`<div class="panel pad"><h3>${p.name}</h3>${figs(p.figures)}
${tw(html`<table><thead><tr><th scope="col">Search term</th><th scope="col" class="n">Views</th><th scope="col" class="n">Share</th></tr></thead><tbody>${p.rows.map((row) => html`<tr><td>${row.term}</td><td class="n">${row.views}</td><td class="n">${row.share}</td></tr>`)}</tbody></table>`)}
${notes(p.notes)}</div>`);
  return html`<section id="search-on-social"><h2>Search on social platforms (entered by the user)</h2><p class="note">${v.supplied}</p><p class="meta-p">From the file <code>${v.file}</code>, imported on ${v.imported}. Period: ${v.period}.</p>${platforms}${notes(v.notes)}</section>`;
}

/** @param {Report} r */
function reachSection(r) {
  const v = r.reach;
  if (v === null) return '';
  const link = (/** @type {string|null} */ url) => {
    const href = url === null ? null : safeHttpUrl(url);
    return href === null ? '—' : html`<a href="${href}" rel="noopener noreferrer nofollow">Post</a>`;
  };
  const tiktok = v.tiktok === null ? '' : html`<div class="panel pad"><h3>TikTok</h3><p class="meta-p">From the file <code>${v.tiktok.file}</code>, imported on ${v.tiktok.imported}. Period: ${v.tiktok.period}.</p>${figs(v.tiktok.figures)}
${tw(html`<table><thead><tr><th scope="col">Month</th><th scope="col" class="n">Days</th><th scope="col" class="n">Video views</th><th scope="col" class="n">Profile views</th></tr></thead><tbody>${v.tiktok.months.map((m) => html`<tr><td>${m.month}</td><td class="n">${m.days}</td><td class="n">${m.video_views}</td><td class="n">${m.profile_views}</td></tr>`)}</tbody></table>`)}
${notes(v.tiktok.notes)}</div>`;
  const x = v.x === null ? '' : html`<div class="panel pad"><h3>X</h3><p class="meta-p">From the file <code>${v.x.file}</code>, imported on ${v.x.imported}. Period: ${v.x.period}.</p>${figs(v.x.figures)}
${tw(html`<table><thead><tr><th scope="col">Date</th><th scope="col" class="n">Impressions</th><th scope="col" class="n">Engagements</th><th scope="col" class="n">URL clicks</th><th scope="col" class="n">Profile visits</th><th scope="col">Post</th></tr></thead><tbody>${v.x.posts.map((p) => html`<tr><td>${p.date}</td><td class="n">${p.impressions}</td><td class="n">${p.engagements}</td><td class="n">${p.url_clicks}</td><td class="n">${p.profile_visits}</td><td>${link(p.url)}</td></tr>`)}</tbody></table>`)}
${notes(v.x.notes)}</div>`;
  const instagram = v.instagram === null ? '' : html`<div class="panel pad"><h3>Instagram</h3><p class="meta-p">From the file <code>${v.instagram.file}</code>, imported on ${v.instagram.imported}. Period: ${v.instagram.period}.</p>${figs(v.instagram.figures)}
${tw(html`<table><thead><tr><th scope="col">Date</th><th scope="col">Type</th><th scope="col" class="n">Views</th><th scope="col" class="n">Reach</th><th scope="col" class="n">Likes</th><th scope="col" class="n">Comments</th><th scope="col" class="n">Saves</th><th scope="col">Post</th></tr></thead><tbody>${v.instagram.posts.map((p) => html`<tr><td>${p.date}</td><td>${p.type}</td><td class="n">${p.views}</td><td class="n">${p.reach}</td><td class="n">${p.likes}</td><td class="n">${p.comments}</td><td class="n">${p.saves}</td><td>${link(p.url)}</td></tr>`)}</tbody></table>`)}
${notes(v.instagram.notes)}</div>`;
  return html`<section id="social-reach"><h2>Reach on social platforms (imported)</h2><p class="note">${v.supplied}</p>${tiktok}${x}${instagram}</section>`;
}

/** @param {Report} r */
function youtubeSection(r) {
  const y = r.youtube;
  if (y === null) return '';
  /** @param {string} heading @param {NonNullable<typeof y.terms>} p @param {string} first */
  const part = (heading, p, first) => html`<div class="panel pad"><h3>${heading}</h3><p class="meta-p">From the file <code>${p.file}</code>, imported on ${p.imported}. Period: ${p.period}.</p>${figs(p.figures)}
${tw(html`<table><thead><tr><th scope="col">${first}</th><th scope="col" class="n">Views</th><th scope="col" class="n">Share</th><th scope="col" class="n">Watch time (hours)</th></tr></thead><tbody>${p.rows.map((row) => html`<tr><td>${row.name}</td><td class="n">${row.views}</td><td class="n">${row.share}</td><td class="n">${row.hours}</td></tr>`)}</tbody></table>`)}
${notes(p.notes)}</div>`;
  return html`<section id="search-on-youtube"><h2>Search on YouTube (imported)</h2><p class="note">${y.supplied}</p>${y.terms === null ? '' : part('YouTube search terms', y.terms, 'Search term')}${y.sources === null ? '' : part('Traffic sources', y.sources, 'Traffic source')}</section>`;
}

/** @param {Report} r */
function search(r) {
  const s = r.search;
  if (s === null) return '';
  const sources = s.sources.map((source) => html`<div class="panel pad"><h3>${source.name}</h3>
<dl><dt>Report</dt><dd>${source.report}, from the file <code>${source.file}</code>, imported on ${source.imported}.</dd>
<dt>Period</dt><dd>${source.periodText}</dd>
${source.filters.length > 0 ? html`<dt>Filters stated in the export</dt><dd>${source.filters.map((f, i) => html`${i > 0 ? '; ' : ''}${f.name}: ${f.value}`)}</dd>` : ''}
<dt>Matched with this audit</dt><dd>${source.matchText}</dd></dl>
${figs(source.figures)}
<p class="meta-p">${source.totalsNote}</p>
${tw(html`<table><thead><tr><th scope="col">Page</th><th scope="col" class="n">Clicks</th><th scope="col" class="n">Impressions</th><th scope="col" class="n">CTR</th><th scope="col" class="n">Position</th><th scope="col" class="n">Findings in this audit</th></tr></thead><tbody>${source.topPages.map((page) => html`<tr><td>${urlHtml(page.url)}</td><td class="n">${page.clicks}</td><td class="n">${page.impressions}</td><td class="n">${page.ctr}</td><td class="n">${page.position}</td><td class="n">${page.findings}</td></tr>`)}</tbody></table>`)}
${clickThrough(source.clickThrough)}
${source.queries === null ? '' : queriesPart(source.queries)}
${notes(source.notes)}</div>`);
  return html`<section id="search-performance"><h2>Search performance (imported)</h2><p class="note">${s.supplied}</p>${sources}<p class="meta-p">${s.orderNote}</p></section>`;
}

/** @param {Report} r */
function keywordsSection(r) {
  const k = r.keywords;
  if (k === null) return '';
  // A keyword comes from the file: shown as code, escaped, never a link.
  const rows = tw(html`<table><thead><tr><th scope="col">Keyword</th><th scope="col" class="n">Impressions (Bing)</th><th scope="col">Trend</th><th scope="col">In Search Console</th><th scope="col">A crawled page's title or main heading uses it</th></tr></thead><tbody>${k.rows.map((row) => html`<tr><td><code>${row.keyword}</code></td><td class="n">${row.impressions}</td><td>${row.trend}</td><td>${row.searchConsole}</td><td>${row.onPage}</td></tr>`)}</tbody></table>`);
  return html`<section id="keyword-research"><h2>Keyword research (Bing's estimate)</h2><p class="note">${k.supplied}</p><p class="meta-p">From the file <code>${k.file}</code>, imported on ${k.imported}. Period: ${k.period}.</p>${figs(k.figures)}
${rows}${notes(k.notes)}</section>`;
}

/** @param {Report} r */
function trendsSection(r) {
  const t = r.trends;
  if (t === null) return '';
  // A search comes from the file: shown as code, escaped, never a link.
  const lists = t.lists.map((list) => html`<div class="panel pad"><h3>${list.heading}</h3><p class="meta-p">From the file <code>${list.file}</code>, imported on ${list.imported}. Period: ${list.period}. Region: ${list.geo}.</p>
${tw(html`<table><thead><tr><th scope="col">Search</th><th scope="col" class="n">Interest (0–100)</th><th scope="col" class="n">Change</th></tr></thead><tbody>${list.rows.map((row) => html`<tr><td><code>${row.query}</code></td><td class="n">${row.interest}</td><td class="n">${row.change}</td></tr>`)}</tbody></table>`)}
${notes(list.notes)}</div>`);
  return html`<section id="related-searches"><h2>Related searches (Google Trends)</h2><p class="note">${t.supplied}</p>${lists}${notes(t.notes)}</section>`;
}

/** @param {Report} r */
function internalLinksSection(r) {
  const l = r.internalLinks;
  if (l === null) return '';
  // The search and the sentence are text of the profile, an export and the audited pages: shown as code, escaped, never a link.
  const rows = l.rows.length === 0 ? '' : tw(html`<table><thead><tr><th scope="col">Page to edit</th><th scope="col">Link to</th><th scope="col">Search</th><th scope="col">Where the page mentions it</th></tr></thead><tbody>${l.rows.map((row) => html`<tr><td>${urlHtml(row.from)}</td><td>${urlHtml(row.to)}</td><td><code>${row.query}</code></td><td>${row.sentence === '—' ? '—' : html`<code>${row.sentence}</code>`}</td></tr>`)}</tbody></table>`);
  return html`<section id="internal-link-suggestions"><h2>Internal link suggestions</h2><p class="note">${l.supplied}</p>${rows}${notes(l.notes)}</section>`;
}

/** @param {Report} r */
function suggestions(r) {
  if (r.recommendations.length === 0) return '';
  return html`<section id="suggestions"><h2>Suggestions (not scored)</h2><div class="panel pad"><p class="tag">${SUGGESTIONS_NOTE}</p>
<ol class="recs">${r.recommendations.map((item) => html`<li><h3>${item.title}</h3><p>${item.detail}</p></li>`)}</ol>
</div></section>`;
}

/** @param {Report} r */
function notRun(r) {
  const body =
    r.notRun.length === 0
      ? html`<p>All checks ran.</p>`
      : tw(html`<table><thead><tr><th scope="col">Check</th><th scope="col">Status</th><th scope="col">Reason</th></tr></thead><tbody>${r.notRun.map((c) => html`<tr><td><code>${c.id}</code></td><td>${c.status === 'error' ? 'Error' : 'Skipped'}</td><td>${c.reason}</td></tr>`)}</tbody></table>`);
  return html`<section id="not-run"><h2>Checks that did not run</h2><div class="panel pad">${body}</div></section>`;
}

/**
 * @param {NonNullable<Report['comparison']>['resolved']} list
 * @param {string} heading
 */
function changeList(list, heading) {
  if (list.total === 0) return '';
  return html`<h3>${heading} (${plural(list.total, 'finding')})</h3><ul>${list.items.map((item) => html`<li>${item.title} (<code>${item.checkId}</code>): ${item.count}</li>`)}${list.more > 0 ? html`<li>+${plural(list.more, 'more check')}</li>` : ''}</ul>`;
}

/** @param {Report} r */
function changes(r) {
  const c = r.comparison;
  if (c === null) return '';
  const rows = c.scores.map((s) => html`<tr><td>${s.label}</td><td class="n">${s.fromText ?? scoreText(s.from)}</td><td class="n">${s.toText ?? scoreText(s.to)}</td><td class="n">${s.delta === null ? 'n/a' : `${s.delta > 0 ? '+' : ''}${s.delta}`}</td></tr>`);
  return html`<section id="changes"><h2>Changes since the previous run</h2><div class="panel pad">
<p>Compared with run <code>${c.baseRunId}</code>.</p>
${figs([{ value: String(c.resolved.total), label: 'Resolved' }, { value: String(c.added.total), label: 'New' }, { value: String(c.persisting), label: 'Still present' }])}
${rows.length > 0 ? tw(html`<table><thead><tr><th scope="col">Module</th><th scope="col" class="n">Before</th><th scope="col" class="n">Now</th><th scope="col" class="n">Change</th></tr></thead><tbody>${rows}</tbody></table>`) : ''}
${changeList(c.resolved, 'Resolved')}${changeList(c.added, 'New')}
${c.notes.length > 0 ? html`<div class="warn"><strong>Caveats</strong><ul>${c.notes.map((note) => html`<li>${note}</li>`)}</ul></div>` : ''}
</div></section>`;
}

/** @param {Report} r */
function progress(r) {
  const p = r.progress;
  if (p === null) return '';
  const rows = p.rows.map((row) => html`<tr><td>${row.date}${row.current ? html` <b>(this audit)</b>` : ''}</td><td><code>${row.runId}</code></td><td class="n">${row.findings}</td>${row.cells.map((value) => html`<td class="n">${value}</td>`)}</tr>`);
  return html`<section id="progress"><h2>Progress over time</h2><div class="panel pad">
<p>${p.note}</p>
${tw(html`<table><thead><tr><th scope="col">Date</th><th scope="col">Run</th><th scope="col" class="n">Findings</th>${p.columns.map((label) => html`<th scope="col" class="n">${label}</th>`)}</tr></thead><tbody>${rows}</tbody></table>`)}
${p.notes.length > 0 ? html`<div class="warn"><strong>Caveats</strong><ul>${p.notes.map((note) => html`<li>${note}</li>`)}</ul></div>` : ''}
</div></section>`;
}

/** @param {Report} r */
function method(r) {
  return html`<section id="method"><h2>Method</h2><div class="panel pad method"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m16.5 16.5 5 5"/></svg>
<div>${r.method.map(({ label, text }) => html`<p><strong>${label}.</strong> ${text}</p>`)}</div></div></section>`;
}

/**
 * The contents list: the sections in the order of the page with the number of
 * findings where it helps, and the modules with findings, each with its count
 * and, in words, how many are critical or high.
 * @param {{id: string, label: string, count?: number}[]} main
 * @param {Module[]} modules
 * @param {{id: string, label: string}[]} context
 */
function contents(main, modules, context) {
  const item = (/** @type {string} */ id, /** @type {string} */ label, /** @type {Html|string} */ count = '') => html`<li><a href="#${id}">${label}${count === '' ? '' : html` <span class="ct">${count}</span>`}</a></li>`;
  const moduleCount = (/** @type {Module} */ m) => {
    const counts = severityCounts(m.groups);
    const total = findingCount(m.groups);
    const urgent = counts.filter((c) => c.severity === 'critical' || c.severity === 'high').map((c) => `${c.count} ${c.severity}`);
    return urgent.length > 0 ? html`<b>${urgent.join(', ')}</b> &middot; ${total}` : html`${total}`;
  };
  return html`<nav class="idx" aria-label="Contents"><p class="nh">Contents</p><ol>${main.map((s) => item(s.id, s.label, s.count === undefined ? '' : String(s.count)))}</ol>
${modules.length > 0 ? html`<p class="nh">Findings by module</p><ol>${modules.map((m) => item(m.id, m.label, moduleCount(m)))}</ol>` : ''}
<p class="nh">About this audit</p><ol>${context.map((s) => item(s.id, s.label))}</ol></nav>`;
}

/**
 * Render the audit as one self-contained HTML file: inline CSS, no scripts and
 * no external requests (the logo is a data URI), with a print style sheet.
 * Pure: the same arguments always give the same bytes, and dates come from
 * `run.created_at`. Every dynamic string is escaped by the `html` template tag,
 * and only http and https URLs become links.
 *
 * The page leads with what the reader acts on (summary, scores, top fixes,
 * fixes verified, changes, findings, suggestions); the context the findings
 * rest on (scope, layers, Core Web Vitals, imported data, AI readiness,
 * observations, checks that did not run, method) follows, all listed in the
 * contents.
 * @param {Run} run
 * @param {{
 *   executiveSummary?: string, recommendations?: {title: string, detail: string}[], brandName?: string,
 *   logoDataUri?: string, comparison?: import('../store/compare.js').RunComparison, maxUrlsPerCheck?: number,
 * }} [options]
 * @returns {string}
 */
export function renderHtml(run, options) {
  const r = buildReport(run, options);
  const modules = byModule(r);
  const total = findingCount(r.groups);
  /** @type {{id: string, label: string, count?: number, body: Html|string}[]} */
  const lead = [
    { id: 'summary', label: 'At a glance', body: summary(r) },
    { id: 'scores', label: 'Scores', body: scores(r, modules) },
    { id: 'top-fixes', label: 'Top fixes', count: r.topFixes.length, body: topFixes(r) },
    { id: 'fixes', label: 'Fixes verified', body: fixes(r) },
    { id: 'changes', label: 'Changes since the previous run', body: changes(r) },
    { id: 'progress', label: 'Progress over time', body: progress(r) },
    { id: 'findings', label: 'All findings', count: total, body: allFindings(r, modules) },
    { id: 'suggestions', label: 'Suggestions', body: suggestions(r) },
  ].filter((s) => s.body !== '');
  const context = [
    { id: 'scope', label: 'Scope and limits', body: scope(r) },
    { id: 'layers', label: 'Status by layer', body: layers(r) },
    { id: 'core-web-vitals', label: 'Core Web Vitals', body: vitals(r) },
    { id: 'search-performance', label: 'Search performance', body: search(r) },
    { id: 'keyword-research', label: 'Keyword research', body: keywordsSection(r) },
    { id: 'related-searches', label: 'Related searches', body: trendsSection(r) },
    { id: 'internal-link-suggestions', label: 'Internal link suggestions', body: internalLinksSection(r) },
    { id: 'links-from-other-sites', label: 'Links from other sites', body: linksSection(r) },
    { id: 'play-reviews', label: 'Google Play reviews', body: reviewsSection(r) },
    { id: 'search-on-youtube', label: 'Search on YouTube', body: youtubeSection(r) },
    { id: 'search-on-social', label: 'Search on social platforms', body: socialSection(r) },
    { id: 'social-reach', label: 'Reach on social platforms', body: reachSection(r) },
    { id: 'ai-search-performance', label: 'AI search performance', body: aiVisibilitySection(r) },
    { id: 'ai-readiness', label: 'AI search readiness', body: aiSection(r) },
    { id: 'server-logs', label: 'AI crawlers in the logs', body: logsSection(r) },
    { id: 'observed', label: 'Observed', body: observed(r) },
    { id: 'not-run', label: 'Checks that did not run', body: notRun(r) },
    { id: 'method', label: 'Method', body: method(r) },
  ].filter((s) => s.body !== '');
  const page = html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="${raw(CSP)}">
<title>${r.title}: ${r.host}</title>
<style>${raw(CSS)}</style>
</head>
<body>
${SPRITE}
<div class="shell">
${titleBlock(r)}
${contents(lead, modules, context)}
<main>
${lead.map((s) => s.body)}${context.map((s) => s.body)}
</main>
<footer>Seekwide ${r.pluginVersion} &middot; rules ${r.rulesVersion} &middot; run <code>${r.runId}</code> &middot; ${r.date.iso}</footer>
</div>
</body>
</html>
`;
  return page.toString();
}
