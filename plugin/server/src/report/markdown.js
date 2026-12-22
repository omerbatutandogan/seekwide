/** @import { Run } from '../types.js' */

import { CONFIDENCE_NOTE, FIXES_NOTE, FIX_OUTCOME_LABELS, RATING_LABELS, SCORE_NOTE, SEVERITY_LABELS, SUGGESTIONS_NOTE, SUMMARY_NOTE } from './copy.js';
import { mdCode, mdText, mdUrl } from './escape.js';
import { plural } from './facts.js';
import { affectedText, confidenceText } from './findings.js';
import { buildReport } from './model.js';
import { CTR_NONE, CTR_TOO_FEW, QUERY_CTR_NONE, QUERY_CTR_TOO_FEW, trafficText } from './search.js';
import { OBSERVED_NOTE } from './observations.js';

/** @typedef {ReturnType<typeof buildReport>} Report */

/**
 * @param {string[]} header
 * @param {string[][]} rows Cells that are already Markdown-safe.
 * @returns {string[]}
 */
function table(header, rows) {
  return [`| ${header.join(' | ')} |`, `|${header.map(() => '---').join('|')}|`, ...rows.map((row) => `| ${row.join(' | ')} |`)];
}

/** @param {string} severity */
const severity = (severity) => SEVERITY_LABELS[/** @type {keyof typeof SEVERITY_LABELS} */ (severity)];


/**
 * @param {number|null} value
 * @returns {string}
 */
const scoreText = (value) => (value === null ? 'n/a' : String(value));

/**
 * @param {Report['groups'][number]['shown'][number]} finding
 * @returns {string}
 */
function evidenceCell(finding) {
  const parts = finding.evidence.map((part) => `${part.label}: ${part.kind === 'code' ? mdCode(part.value, true) : mdText(part.value)}`);
  if (finding.selector) parts.push(`Selector: ${mdCode(finding.selector, true)}`);
  if (finding.line !== null) parts.push(`Line ${finding.line}`);
  if (finding.source !== null) {
    const { file, line, route } = finding.source;
    parts.push(`Source: ${mdCode(line === null ? file : `${file}:${line}`, true)}${route === null ? '' : ` (route ${mdCode(route, true)})`}`);
  }
  if (finding.traffic && finding.url !== null && finding.traffic.impressions + finding.traffic.clicks > 0) parts.push(`Search data: ${trafficText(finding.traffic)}`);
  if (finding.related.length > 0) {
    const shown = finding.related.slice(0, 3).map((url) => mdUrl(url, true));
    const rest = finding.related.length - shown.length;
    parts.push(`Also: ${shown.join(' ')}${rest > 0 ? ` +${rest} more` : ''}`);
  }
  return parts.length > 0 ? parts.join(' · ') : '—';
}

/** @param {Report} r */
function header(r) {
  const lines = [`# ${mdText(r.title)}`, '', `- **Site:** ${mdUrl(r.startUrl)}`, `- **Date:** ${mdText(r.date.long)}`];
  if (r.brand) lines.push(`- **Prepared by:** ${mdText(r.brand)}`);
  lines.push(`- **Run:** ${mdCode(r.runId)}`, '');
  return lines;
}

/** @param {Report} r */
function summary(r) {
  const lines = ['## Summary', ''];
  if (r.summary.written) lines.push(`*${mdText(SUMMARY_NOTE)}*`, '');
  for (const paragraph of r.summary.paragraphs) lines.push(mdText(paragraph), '');
  lines.push(`**Measured:** ${r.figures.map((f) => `${mdText(f.label)}: ${mdText(f.value)}`).join(' · ')}`, '');
  return lines;
}

/** @param {Report} r */
function scope(r) {
  return ['## Scope and limits', '', ...r.scope.map((row) => `- **${mdText(row.label)}:** ${mdText(row.value)}`), ''];
}

/** @param {Report} r */
function fixes(r) {
  const f = r.fixes;
  if (f === null) return [];
  const lines = ['## Fixes verified in this run', '', `${mdText(f.summary)} Compared with run ${mdCode(f.baseRunId)}.`, '', `*${mdText(FIXES_NOTE)}*`, ''];
  const rows = f.rows.map((row) => [
    `**${FIX_OUTCOME_LABELS[row.outcome]}**`,
    `${mdText(row.title)} (${mdCode(row.checkId, true)})`,
    row.url === null ? 'Whole site' : mdUrl(row.url, true),
    row.file === null ? '—' : mdCode(row.file, true),
    mdText(row.replacedBy.length > 0 ? `${row.detail} Now reported: ${row.replacedBy.join('; ')}.` : row.detail),
  ]);
  lines.push(...table(['Result', 'Finding', 'Page', 'Source file', 'What the re-audit found'], rows), '');
  if (f.more > 0) lines.push(`+${f.more} more not shown.`, '');
  if (f.notes.length > 0) lines.push('**Caveats**', '', ...f.notes.map((note) => `- ${mdText(note)}`), '');
  return lines;
}

/** @param {Report} r */
function layers(r) {
  const rows = r.layers.map((layer) => [
    mdText(layer.name),
    layer.measured ? mdText(layer.status) : `**${mdText(layer.status)}**`,
    mdText(layer.detail === null ? layer.text : `${layer.text} ${layer.detail}`),
  ]);
  return ['## Status by layer', '', ...table(['Layer', 'Status', 'What it covers'], rows), ''];
}

/** @param {Report} r */
function scores(r) {
  const lines = ['## Scores', ''];
  if (r.scores.length === 0) return [...lines, 'No module was scored.', ''];
  const rows = r.scores.map((s) => [
    mdText(s.label),
    s.counted !== null ? mdText(s.counted) : s.score === null ? (s.note ? mdText(s.note) : 'n/a') : `${s.score} / 100`,
    `${Math.round(s.coverage * 100)}%`,
    `${s.checksRun} of ${s.checksTotal}${s.checksSkipped > 0 ? ` (${s.checksSkipped} skipped)` : ''}`,
  ]);
  return [...lines, ...table(['Module', 'Result', 'Coverage', 'Checks run'], rows), '', `*${mdText(SCORE_NOTE)}*`, ''];
}

/** @param {Report} r */
function vitals(r) {
  const v = r.vitals;
  if (v === null) return [];
  const lines = ['## Core Web Vitals', '', ...v.sources.map((source) => `- **${mdText(source.label)}:** ${mdText(source.value)}`), ''];
  if (v.rows.length > 0) {
    const rows = v.rows.map((row) => [
      row.url === null ? mdText(row.label ?? '') : mdUrl(row.url, true),
      mdText(row.why),
      // A value is formatted from a number by this plugin, so it holds nothing Markdown could read as markup.
      ...row.cells.map((cell) => (cell === null ? '—' : `${cell.value} (${RATING_LABELS[cell.rating].toLowerCase()})`)),
    ]);
    lines.push(...table(['Page', 'Why it was measured', ...v.columns], rows), '', `*${mdText(v.legend)}*`, '');
  }
  if (v.notes.length > 0) lines.push(...v.notes.map((note) => `- ${mdText(note)}`), '');
  return lines;
}

/** @param {NonNullable<Report['search']>['sources'][number]['clickThrough']} c */
function clickThrough(c) {
  const lines = ['#### Click-through rate by position', ''];
  if (!c.compared) return [...lines, `${mdText(CTR_TOO_FEW)}`, ''];
  lines.push(...table(['Position', 'Pages compared', 'Median CTR'], c.bands.map((band) => [mdText(band.label), String(band.pages), band.median])), '');
  if (c.listed === 0) lines.push(mdText(CTR_NONE), '');
  else {
    const rows = c.pages.map((page) => [mdUrl(page.url, true), page.position, page.impressions, page.ctr, page.median, page.snippet.length === 0 ? '—' : page.snippet.map(mdText).join('; ')]);
    lines.push(...table(['Page', 'Position', 'Impressions', 'CTR', 'Median at that position', 'Title and description findings'], rows), '');
    if (c.listed > c.pages.length) lines.push(mdText(`${c.listed} pages in all; the ${c.pages.length} with the most impressions are shown.`), '');
  }
  return [...lines, `*${mdText(c.note)}*`, ''];
}

/** @param {NonNullable<NonNullable<Report['search']>['sources'][number]['queries']>} q */
function queries(q) {
  // Code spans: a query is what someone typed, so it never becomes a link or markup.
  /** @param {{query: string, brand: boolean}} row */
  // In a table cell: a pipe inside a query would otherwise end the cell and leave the rest outside the code span.
  const name = (row) => `${mdCode(row.query, true)}${row.brand ? ' (brand)' : ''}`;
  const lines = ['#### Searches', '', mdText(`${q.count} queries in the export, most clicks first.`), ''];
  lines.push(...table(['Query', 'Clicks', 'Impressions', 'CTR', 'Position'], q.top.map((row) => [name(row), row.clicks, row.impressions, row.ctr, row.position])), '');
  lines.push('#### Within reach: position 8 to 20', '');
  if (q.near.listed === 0) lines.push(mdText('No query with 50 or more impressions has an average position from 8 to 20.'), '');
  else {
    lines.push(...table(['Query', 'Impressions', 'Clicks', 'Position'], q.near.rows.map((row) => [name(row), row.impressions, row.clicks, row.position])), '');
    if (q.near.listed > q.near.rows.length) lines.push(mdText(`${q.near.listed} queries in all; the ${q.near.rows.length} with the most impressions are shown.`), '');
  }
  lines.push(`*${mdText(q.near.note)}*`, '', '#### Click-through rate of queries by position', '');
  const c = q.clickThrough;
  if (!c.compared) lines.push(mdText(QUERY_CTR_TOO_FEW), '');
  else {
    lines.push(...table(['Position', 'Queries compared', 'Median CTR'], c.bands.map((band) => [mdText(band.label), String(band.rows), band.median])), '');
    if (c.listed === 0) lines.push(mdText(QUERY_CTR_NONE), '');
    else {
      lines.push(...table(['Query', 'Position', 'Impressions', 'CTR', 'Median at that position'], c.rows.map((row) => [name(row), row.position, row.impressions, row.ctr, row.median])), '');
      if (c.listed > c.rows.length) lines.push(mdText(`${c.listed} queries in all; the ${c.rows.length} with the most impressions are shown.`), '');
    }
    lines.push(`*${mdText(c.note)}*`, '');
  }
  lines.push('#### Brand and other searches', '');
  if (q.brand === null) lines.push(mdText(/** @type {string} */ (q.brandMissing)), '');
  else lines.push(...table(['', 'Queries', 'Clicks', 'Impressions', 'CTR'], q.brand.map((row) => [mdText(row.label), row.queries, row.clicks, row.impressions, row.ctr])), '');
  if (q.targets.length > 0) {
    lines.push('#### Target queries from the profile', '');
    lines.push(...table(['Query', 'Clicks', 'Impressions', 'CTR', 'Position'], q.targets.map((row) => [mdCode(row.query, true), row.found ? row.clicks : 'Not in the export', row.impressions, row.ctr, row.position])), '');
  }
  if (q.notes.length > 0) lines.push(...q.notes.map((note) => `- ${mdText(note)}`), '');
  return lines;
}

/** @param {Report} r */
function search(r) {
  const s = r.search;
  if (s === null) return [];
  const lines = ['## Search performance (imported)', '', `*${mdText(s.supplied)}*`, ''];
  for (const source of s.sources) {
    lines.push(`### ${mdText(source.name)}`, '');
    lines.push(`- **Report:** ${mdText(source.report)}, from the file ${mdCode(source.file)}, imported on ${mdText(source.imported)}.`);
    lines.push(`- **Period:** ${mdText(source.periodText)}`);
    // Code spans: text from the file, an address in it included, never becomes a link or markup (review of 2026-11-13).
    if (source.filters.length > 0) lines.push(`- **Filters stated in the export:** ${source.filters.map((f) => `${mdCode(f.name) || '—'}: ${mdCode(f.value) || '—'}`).join('; ')}`);
    lines.push(`- **Totals:** ${source.figures.map((f) => `${mdText(f.label)}: ${mdText(f.value)}`).join(' · ')}`);
    lines.push(`- **Matched with this audit:** ${mdText(source.matchText)}`, '', `*${mdText(source.totalsNote)}*`, '');
    const rows = source.topPages.map((page) => [mdUrl(page.url, true), page.clicks, page.impressions, page.ctr, page.position, page.findings]);
    lines.push(...table(['Page', 'Clicks', 'Impressions', 'CTR', 'Position', 'Findings in this audit'], rows), '');
    lines.push(...clickThrough(source.clickThrough));
    if (source.queries !== null) lines.push(...queries(source.queries));
    if (source.notes.length > 0) lines.push(...source.notes.map((note) => `- ${mdText(note)}`), '');
  }
  return [...lines, `*${mdText(s.orderNote)}*`, ''];
}

/** @param {Report} r */
function keywordsSection(r) {
  const k = r.keywords;
  if (k === null) return [];
  const lines = ['## Keyword research (Bing\'s estimate)', '', `*${mdText(k.supplied)}*`, ''];
  lines.push(`- **File:** ${mdCode(k.file)}, imported on ${mdText(k.imported)}.`, `- **Period:** ${mdText(k.period)}`);
  lines.push(`- **Totals:** ${k.figures.map((f) => `${mdText(f.label)}: ${mdText(f.value)}`).join(' · ')}`, '');
  // Code spans in table cells: a keyword comes from the file, so it never becomes a link or markup, and a pipe in it cannot end the cell.
  lines.push(...table(['Keyword', 'Impressions (Bing)', 'Trend', 'In Search Console', 'A crawled page\'s title or main heading uses it'],
    k.rows.map((row) => [mdCode(row.keyword, true), row.impressions, row.trend, row.searchConsole, row.onPage])), '');
  lines.push(...k.notes.map((note) => `- ${mdText(note)}`), '');
  return lines;
}

/** @param {Report} r */
function trendsSection(r) {
  const t = r.trends;
  if (t === null) return [];
  const lines = ['## Related searches (Google Trends)', '', `*${mdText(t.supplied)}*`, ''];
  for (const list of t.lists) {
    lines.push(`### ${mdText(list.heading)}`, '');
    lines.push(`- **File:** ${mdCode(list.file)}, imported on ${mdText(list.imported)}.`, `- **Period:** ${mdText(list.period)}`, `- **Region:** ${mdText(list.geo)}`, '');
    // Code spans in table cells: a search comes from the file, so it never becomes a link or markup, and a pipe in it cannot end the cell.
    lines.push(...table(['Search', 'Interest (0–100)', 'Change'], list.rows.map((row) => [mdCode(row.query, true), row.interest, row.change])), '');
    if (list.notes.length > 0) lines.push(...list.notes.map((note) => `- ${mdText(note)}`), '');
  }
  lines.push(...t.notes.map((note) => `- ${mdText(note)}`), '');
  return lines;
}

/** @param {Report} r */
function internalLinksSection(r) {
  const l = r.internalLinks;
  if (l === null) return [];
  const lines = ['## Internal link suggestions', '', `*${mdText(l.supplied)}*`, ''];
  // Code spans in table cells: the search and the sentence are text of the profile, an export and the audited pages,
  // so they never become a link or markup (GitHub links a bare www. or https:// in text), and a pipe cannot end the cell.
  if (l.rows.length > 0) {
    lines.push(...table(['Page to edit', 'Link to', 'Search', 'Where the page mentions it'],
      l.rows.map((row) => [mdUrl(row.from, true), mdUrl(row.to, true), mdCode(row.query, true), row.sentence === '—' ? '—' : mdCode(row.sentence, true)])), '');
  }
  lines.push(...l.notes.map((note) => `- ${mdText(note)}`), '');
  return lines;
}

/** @param {Report} r */
function linksSection(r) {
  const l = r.links;
  if (l === null) return [];
  const lines = ['## Links from other sites (imported)', '', `*${mdText(l.supplied)}*`, ''];
  if (l.targets !== null) {
    const t = l.targets;
    lines.push('### Pages other sites link to', '', `- **File:** ${mdCode(t.file)}, imported on ${mdText(t.imported)}.`);
    lines.push(`- **Totals:** ${t.figures.map((f) => `${mdText(f.label)}: ${mdText(f.value)}`).join(' · ')}`, '');
    lines.push(...table(['Page', 'Incoming links', 'Linking sites', 'In this audit'], t.rows.map((row) => [mdUrl(row.url, true), row.links, row.sites, mdText(row.state)])), '');
    if (t.notes.length > 0) lines.push(...t.notes.map((note) => `- ${mdText(note)}`), '');
  }
  if (l.latest !== null) {
    const a = l.latest;
    lines.push('### Latest links', '', `- **File:** ${mdCode(a.file)}, imported on ${mdText(a.imported)}.`);
    lines.push(`- **Totals:** ${a.figures.map((f) => `${mdText(f.label)}: ${mdText(f.value)}`).join(' · ')}`, '');
    lines.push(...table(['Linking site', 'Linking pages', 'Last crawled'], a.hosts.map((host) => [mdCode(host.host), host.pages, host.newest])), '');
    if (a.notes.length > 0) lines.push(...a.notes.map((note) => `- ${mdText(note)}`), '');
  }
  return lines;
}

/** @param {Report} r */
function reviewsSection(r) {
  const v = r.reviews;
  if (v === null) return [];
  const lines = ['## Google Play reviews (imported)', '', `*${mdText(v.supplied)}*`, '', `- **File:** ${mdCode(v.file)}, imported on ${mdText(v.imported)}.`, ''];
  for (const app of v.apps) {
    lines.push(`### ${mdCode(app.package)}`, '', `- **Totals:** ${app.figures.map((f) => `${mdText(f.label)}: ${mdText(f.value)}`).join(' · ')}`, '');
    lines.push(...table(['Month', 'Reviews', 'Average stars', 'Replied to'], app.months.map((m) => [mdText(m.month), m.reviews, m.average, m.replied])), '');
    if (app.unanswered.length > 0) {
      lines.push('Newest reviews of 1 or 2 stars without a reply:', '');
      lines.push(...table(['Submitted', 'Stars', 'Language', 'Version code', 'Review'], app.unanswered.map((u) => [mdText(u.submitted), u.stars, mdText(u.language), mdText(u.version), u.link === null ? '—' : mdUrl(u.link, true)])), '');
    }
    if (app.notes.length > 0) lines.push(...app.notes.map((note) => `- ${mdText(note)}`), '');
  }
  if (v.notes.length > 0) lines.push(...v.notes.map((note) => `- ${mdText(note)}`), '');
  return lines;
}

/** @param {Report} r */
function youtubeSection(r) {
  const y = r.youtube;
  if (y === null) return [];
  const lines = ['## Search on YouTube (imported)', '', `*${mdText(y.supplied)}*`, ''];
  /** @param {string} heading @param {NonNullable<typeof y.terms>} part @param {string} first */
  const part = (heading, part, first) => {
    lines.push(`### ${heading}`, '', `- **File:** ${mdCode(part.file)}, imported on ${mdText(part.imported)}.`, `- **Period:** ${mdText(part.period)}`);
    lines.push(`- **Totals:** ${part.figures.map((f) => `${mdText(f.label)}: ${mdText(f.value)}`).join(' · ')}`, '');
    lines.push(...table([first, 'Views', 'Share', 'Watch time (hours)'], part.rows.map((row) => [mdCode(row.name, true), row.views, row.share, row.hours])), '');
    if (part.notes.length > 0) lines.push(...part.notes.map((note) => `- ${mdText(note)}`), '');
  };
  if (y.terms !== null) part('YouTube search terms', y.terms, 'Search term');
  if (y.sources !== null) part('Traffic sources', y.sources, 'Traffic source');
  return lines;
}

/** @param {Report} r */
function socialSection(r) {
  const v = r.social;
  if (v === null) return [];
  const lines = ['## Search on social platforms (entered by the user)', '', `*${mdText(v.supplied)}*`, ''];
  lines.push(`- **File:** ${mdCode(v.file)}, imported on ${mdText(v.imported)}.`, `- **Period:** ${mdText(v.period)}`, '');
  for (const platform of v.platforms) {
    lines.push(`### ${mdText(platform.name)}`, '', `- **Totals:** ${platform.figures.map((f) => `${mdText(f.label)}: ${mdText(f.value)}`).join(' · ')}`, '');
    lines.push(...table(['Search term', 'Views', 'Share'], platform.rows.map((row) => [mdCode(row.term, true), row.views, row.share])), '');
    if (platform.notes.length > 0) lines.push(...platform.notes.map((note) => `- ${mdText(note)}`), '');
  }
  lines.push(...v.notes.map((note) => `- ${mdText(note)}`), '');
  return lines;
}

/** @param {Report} r */
function reachSection(r) {
  const v = r.reach;
  if (v === null) return [];
  const lines = ['## Reach on social platforms (imported)', '', `*${mdText(v.supplied)}*`, ''];
  /** @param {string} heading @param {NonNullable<typeof v.tiktok>|NonNullable<typeof v.x>|NonNullable<typeof v.instagram>} part */
  const head = (heading, part) => {
    lines.push(`### ${heading}`, '', `- **File:** ${mdCode(part.file)}, imported on ${mdText(part.imported)}.`, `- **Period:** ${mdText(part.period)}`);
    lines.push(`- **Totals:** ${part.figures.map((f) => `${mdText(f.label)}: ${mdText(f.value)}`).join(' · ')}`, '');
  };
  /** @param {string[]} notes */
  const tail = (notes) => {
    if (notes.length > 0) lines.push(...notes.map((note) => `- ${mdText(note)}`), '');
  };
  if (v.tiktok !== null) {
    head('TikTok', v.tiktok);
    lines.push(...table(['Month', 'Days', 'Video views', 'Profile views'], v.tiktok.months.map((m) => [mdText(m.month), m.days, m.video_views, m.profile_views])), '');
    tail(v.tiktok.notes);
  }
  if (v.x !== null) {
    head('X', v.x);
    lines.push(...table(['Date', 'Impressions', 'Engagements', 'URL clicks', 'Profile visits', 'Post'], v.x.posts.map((p) => [mdText(p.date), p.impressions, p.engagements, p.url_clicks, p.profile_visits, p.url === null ? '—' : mdUrl(p.url, true)])), '');
    tail(v.x.notes);
  }
  if (v.instagram !== null) {
    head('Instagram', v.instagram);
    lines.push(...table(['Date', 'Type', 'Views', 'Reach', 'Likes', 'Comments', 'Saves', 'Post'], v.instagram.posts.map((p) => [mdText(p.date), mdText(p.type), p.views, p.reach, p.likes, p.comments, p.saves, p.url === null ? '—' : mdUrl(p.url, true)])), '');
    tail(v.instagram.notes);
  }
  return lines;
}

/** @param {Report} r */
function aiSection(r) {
  const a = r.ai;
  if (a === null) return [];
  const lines = ['## AI search readiness', '', `*${mdText(a.statements[1])}*`, ''];
  if (a.counts.length > 0) lines.push(...a.counts.map((count) => `- **${mdText(count.label)}:** ${mdText(count.value)}`), '');
  lines.push(`- **Stated AI policy:** ${mdText(a.policy)}`, `- **Training preference:** ${mdText(a.training)}`, `- **llms.txt:** ${mdText(a.llms)}`, '');
  const rows = a.matrix.map((row) => [
    `${mdCode(row.token)}${row.counted ? ' (counted)' : ''}`, mdText(row.vendor), mdText(row.role), `**${mdText(row.access)}**`, mdText(row.robots), row.source === null ? '—' : `${mdUrl(row.source, true)} (${mdText(row.verified)})`,
  ]);
  if (rows.length > 0) lines.push(...table(['Crawler', 'Vendor', 'Purpose', 'robots.txt', 'Vendor says', 'Source (verified)'], rows), '');
  lines.push(...a.statements.filter((_, i) => i !== 1).map((statement) => `*${mdText(statement)}*`), '', `Crawler data verified ${mdText(a.dataDate)}.`, '');
  lines.push('**Check by hand** (an audit from outside cannot see these):', '', ...a.manual.map((item) => `- ${mdText(item)}`), '');
  return lines;
}

/** @param {Report} r */
function aiVisibilitySection(r) {
  const v = r.aiVisibility;
  if (v === null) return [];
  const lines = ['## AI search performance (imported)', '', `*${mdText(v.supplied)}*`, ''];
  for (const source of v.sources) {
    lines.push(`### ${mdText(source.name)}: ${mdText(source.report)}`, '', `- **File:** ${mdCode(source.file)}, imported on ${mdText(source.imported)}`, `- **Period:** ${mdText(source.period)}`,
      ...source.figures.map((figure) => `- **${mdText(figure.label)}:** ${mdText(figure.value)}`), '');
    if (source.pages.length > 0) lines.push(...table(['Page', source.metric], source.pages.map((page) => [mdUrl(page.url, true), page.value])), '');
    if (source.notes.length > 0) lines.push(...source.notes.map((note) => `*${mdText(note)}*`), '');
  }
  return lines;
}

/** @param {Report} r */
function logsSection(r) {
  const l = r.logs;
  if (l === null) return [];
  const lines = ['## AI crawlers in the server logs (imported)', '', `*${mdText(l.supplied)}*`, '', `- **Files:** ${mdText(l.files)}`, `- **Period:** ${mdText(l.period)}`, `- **Lines:** ${mdText(l.linesText)}`, ''];
  if (l.rows.length > 0) {
    lines.push(...table(['Crawler', 'Vendor', 'Requests', 'robots.txt requests', 'Statuses', 'Days', 'Distinct paths', 'robots.txt in this audit'],
      l.rows.map((row) => [mdCode(row.token), mdText(row.vendor), row.requests, row.robotsTxt, mdText(row.statuses), mdText(row.days), row.paths, mdText(row.access)])), '');
  }
  if (l.topPaths.length > 0) lines.push('**Most requested paths:**', '', ...l.topPaths.map((top) => `- ${mdCode(top.token)}: ${mdText(top.paths)}`), '');
  if (l.notes.length > 0) lines.push(...l.notes.map((note) => `*${mdText(note)}*`), '');
  return lines;
}

/** @param {Report} r */
function observed(r) {
  if (r.observations === null) return [];
  const lines = ['## Observed (not scored)', '', `*${mdText(OBSERVED_NOTE)}*`, ''];
  for (const o of r.observations) {
    lines.push(`### ${mdText(o.title)}`, '', ...o.lines.map((line) => `- ${mdText(line)}`));
    if (o.urls.length > 0) lines.push(`- Pages: ${o.urls.map((url) => mdUrl(url, true)).join(' ')}`);
    lines.push('');
    if (o.note !== null) lines.push(`*${mdText(o.note)}*`, '');
    if (o.source !== null) lines.push(`Source: ${mdUrl(o.source, true)}`, '');
  }
  return lines;
}

/** @param {Report} r */
function topFixes(r) {
  const lines = ['## Top fixes', ''];
  if (r.topFixes.length === 0) return [...lines, 'No findings. Every check that ran passed.', ''];
  lines.push(`*${mdText(CONFIDENCE_NOTE)}*`, '');
  r.topFixes.forEach((group, index) => {
    lines.push(`### ${index + 1}. ${mdText(group.title)} (${severity(group.severity)})`, '');
    lines.push(`- **Check:** ${mdCode(group.checkId)}`);
    lines.push(`- **Affected:** ${affectedText(group)} · **Confidence:** ${confidenceText(group)}`);
    if (group.traffic !== null) lines.push(`- **Search data:** ${trafficText(group.traffic)} on the affected pages`);
    if (group.recommendation) lines.push(`- **What to do:** ${mdText(group.recommendation)}`);
    if (group.examples.length > 0) lines.push(`- **Examples:** ${group.examples.map((url) => mdUrl(url)).join(' ')}`);
    if (group.docRef) lines.push(`- **Documentation:** ${mdUrl(group.docRef)}`);
    lines.push('');
  });
  return lines;
}

/**
 * The Wordfence records of the shown findings, whole and each with its link, as the feed's licence asks.
 * @param {Report['groups'][number]['shown']} shown
 * @returns {string[]}
 */
function wordfenceRecordLines(shown) {
  return shown.filter((f) => f.records.length > 0).flatMap((f) => [
    `Wordfence records for ${f.selector ? mdCode(f.selector) : 'this finding'}:`,
    '',
    ...f.records.map((record) => `- [${mdText(record.title)}](${record.link})${[record.cve, record.cvss === null ? null : `CVSS ${record.cvss}`,
      record.affected ? `affected ${record.affected}` : null, record.patched ? `patched: ${record.patched}` : null]
      .filter((part) => part !== null).map((part) => ` · ${mdText(part)}`).join('')}`),
    '',
  ]);
}

/** @param {Report} r */
function allFindings(r) {
  const lines = ['## All findings by check', ''];
  if (r.groups.length === 0) return [...lines, 'No findings.', ''];
  for (const group of r.groups) {
    lines.push(`### ${mdText(group.title)} (${mdCode(group.checkId)})`, '');
    lines.push(`${severity(group.severity)} · ${confidenceText(group)} · ${affectedText(group)}`, '');
    const rows = group.shown.map((f) => [f.url === null ? 'Whole site' : mdUrl(f.url, true), evidenceCell(f)]);
    lines.push(...table(['URL', 'Evidence'], rows), '');
    lines.push(...wordfenceRecordLines(group.shown));
    if (group.more > 0) lines.push(`+${group.more} more ${group.more === 1 ? 'finding' : 'findings'} not shown.`, '');
  }
  return lines;
}

/** @param {Report} r */
function suggestions(r) {
  if (r.recommendations.length === 0) return [];
  const lines = ['## Suggestions (not scored)', '', `*${mdText(SUGGESTIONS_NOTE)}*`, ''];
  r.recommendations.forEach((item, index) => {
    lines.push(`### ${index + 1}. ${mdText(item.title)}`, '', mdText(item.detail), '');
  });
  return lines;
}

/** @param {Report} r */
function notRun(r) {
  const lines = ['## Checks that did not run', ''];
  if (r.notRun.length === 0) return [...lines, 'All checks ran.', ''];
  const rows = r.notRun.map((c) => [mdCode(c.id, true), c.status === 'error' ? 'Error' : 'Skipped', mdText(c.reason)]);
  return [...lines, ...table(['Check', 'Status', 'Reason'], rows), ''];
}

/**
 * @param {NonNullable<Report['comparison']>} changes
 * @param {'resolved'|'added'} key
 * @param {string} heading
 */
function changeSection(changes, key, heading) {
  const list = changes[key];
  if (list.total === 0) return [];
  const lines = [`**${heading}** (${plural(list.total, 'finding')})`, ''];
  for (const item of list.items) lines.push(`- ${mdText(item.title)} (${mdCode(item.checkId)}): ${item.count}`);
  if (list.more > 0) lines.push(`- +${plural(list.more, 'more check')}`);
  return [...lines, ''];
}

/** @param {Report} r */
function changes(r) {
  const c = r.comparison;
  if (c === null) return [];
  const lines = ['## Changes since the previous run', '', `Compared with run ${mdCode(c.baseRunId)}.`, ''];
  lines.push(`- **Resolved:** ${plural(c.resolved.total, 'finding')}`, `- **New:** ${plural(c.added.total, 'finding')}`, `- **Still present:** ${c.persisting}`, '');
  if (c.scores.length > 0) {
    const rows = c.scores.map((s) => [mdText(s.label), mdText(s.fromText ?? scoreText(s.from)), mdText(s.toText ?? scoreText(s.to)), s.delta === null ? 'n/a' : `${s.delta > 0 ? '+' : ''}${s.delta}`]);
    lines.push(...table(['Module', 'Before', 'Now', 'Change'], rows), '');
  }
  lines.push(...changeSection(c, 'resolved', 'Resolved'), ...changeSection(c, 'added', 'New'));
  if (c.notes.length > 0) lines.push('**Caveats**', '', ...c.notes.map((note) => `- ${mdText(note)}`), '');
  return lines;
}

/** @param {Report} r */
function progress(r) {
  const p = r.progress;
  if (p === null) return [];
  const rows = p.rows.map((row) => [`${row.date}${row.current ? ' (this audit)' : ''}`, mdCode(row.runId), row.findings, ...row.cells.map(mdText)]);
  const lines = ['## Progress over time', '', mdText(p.note), '', ...table(['Date', 'Run', 'Findings', ...p.columns.map(mdText)], rows), ''];
  if (p.notes.length > 0) lines.push('**Caveats**', '', ...p.notes.map((note) => `- ${mdText(note)}`), '');
  return lines;
}

/** @param {Report} r */
function method(r) {
  return ['## Method', '', ...r.method.flatMap(({ label, text }) => [`**${mdText(label)}.** ${mdText(text)}`, ''])];
}

/**
 * Render the audit as Markdown. Pure: the same arguments always give the same
 * text, and dates come from `run.created_at`. Everything that came from the
 * audited site is escaped or placed in code spans, so evidence containing
 * pipes, backticks, newlines or HTML cannot break tables or inject markup.
 * @param {Run} run
 * @param {{
 *   executiveSummary?: string, recommendations?: {title: string, detail: string}[], brandName?: string,
 *   logoDataUri?: string, comparison?: import('../store/compare.js').RunComparison, maxUrlsPerCheck?: number,
 * }} [options] `logoDataUri` is accepted and ignored: Markdown has no embedded logo.
 * @returns {string}
 */
export function renderMarkdown(run, options) {
  const r = buildReport(run, options);
  const lines = [
    ...header(r), ...summary(r), ...scope(r), ...fixes(r), ...layers(r), ...scores(r), ...vitals(r), ...search(r), ...keywordsSection(r), ...trendsSection(r), ...internalLinksSection(r), ...linksSection(r), ...reviewsSection(r), ...youtubeSection(r), ...socialSection(r), ...reachSection(r), ...aiVisibilitySection(r), ...aiSection(r), ...logsSection(r), ...observed(r), ...topFixes(r),
    ...allFindings(r), ...suggestions(r), ...notRun(r), ...changes(r), ...progress(r), ...method(r),
  ];
  return `${lines.join('\n').trimEnd()}\n`;
}
