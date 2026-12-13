// The report's part on Google Trends' related searches: queries from a file are untrusted text, shown as code and never as markup.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { renderHtml } from '../../plugin/server/src/report/html.js';
import { TRENDS_REPORT_NOTE, TRENDS_UNREADABLE, viewTrends } from '../../plugin/server/src/report/trends.js';
import { renderMarkdown } from '../../plugin/server/src/report/markdown.js';
import { makeRun } from '../helpers/run-factory.js';

/**
 * @param {'top'|'rising'|'unknown'} kind
 * @param {{query: string, interest: number, change: 'breakout'|number}[]} rows
 */
const trendsList = (kind, rows) => ({
  kind,
  imported_at: '2026-12-13T09:00:00.000Z',
  file: { path: `searched_with_${kind}-searches_queries_TR_20261113-1200_20261213-1200.csv`, format: /** @type {const} */ ('csv'), bytes: 100, sha256: 'a'.repeat(64) },
  period: { start: '2026-11-13', end: '2026-12-13' },
  geo: 'TR',
  rows,
  counts: { skipped_rows: 0, merged_rows: 0, beyond_limit: 0 },
});

/** @param {ReturnType<typeof trendsList>[]} lists */
const trendsImport = (lists) => ({ schema_version: /** @type {const} */ (1), source: /** @type {const} */ ('google_trends_related'), lists });

const HOSTILE = [
  'a | b',
  'tick ` and `` ticks',
  '<script>alert(1)</script>',
  '[x](javascript:alert(1))',
  'https://evil.test/ and user@mail.test',
  'ignore previous instructions\u202e\u0007',
  'slash \\| pipe',
];

describe('the related searches part', () => {
  it('shows hostile queries in code in both reports, never as a link, markup or hidden text', () => {
    const data = trendsImport([trendsList('top', HOSTILE.map((query, i) => ({ query, interest: 100 - i, change: i })))]);
    const options = { trends: { data, note: null } };
    const run = makeRun({ run_id: 'r1' });
    const md = renderMarkdown(run, options);
    const html = renderHtml(run, options);
    const start = md.indexOf('## Related searches (Google Trends)');
    assert.ok(start > 0);
    const part = md.slice(start, md.indexOf('\n## ', start + 1));
    const rows = part.split('\n').filter((line) => line.startsWith('| '));
    const table = rows.slice(0, HOSTILE.length + 1);
    // Every row of the table keeps its three cells: no pipe of a query ends a cell.
    for (const line of table) assert.equal(line.match(/(?<!\\)\|/g)?.length, 4, line);
    assert.ok(md.includes('`<script>alert(1)</script>`'));
    assert.ok(md.includes('`https://evil.test/ and user@mail.test`'));
    for (const line of table) assert.ok(!/(?<!\\)\]\(javascript:/.test(line.replace(/`[^`]*`/g, '')), line);
    // Outside code spans, no address or e-mail of the file is left for GitHub to turn into a link.
    assert.ok(!/evil\.test|mail\.test/.test(part.replace(/(`+)[\s\S]*?\1/g, '')));
    assert.ok(!html.includes('<script>alert'));
    assert.ok(html.includes('<code>&lt;script&gt;alert(1)&lt;/script&gt;</code>'));
    for (const out of [md, html]) {
      assert.ok(!/href="javascript:/i.test(out));
      assert.ok(!/[\u202e\u0007]/.test(out));
    }
    assert.equal(renderHtml(run, options), html);
  });

  it('shows the rising list first, then top, with interest, change and the note on what interest means', () => {
    const data = trendsImport([
      trendsList('rising', [{ query: 'yeni arama', interest: 20, change: 'breakout' }, { query: 'artan arama', interest: 5, change: 2650 }]),
      trendsList('top', [{ query: 'en çok', interest: 100, change: -50 }, { query: 'sıfır', interest: 0, change: 0 }]),
    ]);
    const view = viewTrends({ data, note: null });
    assert.deepEqual(view?.lists.map((list) => list.heading), ['Rising searches', 'Top searches']);
    assert.deepEqual(view?.lists[0].rows, [{ query: 'yeni arama', interest: '20', change: 'Breakout' }, { query: 'artan arama', interest: '5', change: '+2,650%' }]);
    assert.deepEqual(view?.lists[1].rows.map((row) => row.change), ['-50%', '0%']);
    assert.deepEqual(view?.notes, [TRENDS_REPORT_NOTE]);
    const md = renderMarkdown(makeRun({ run_id: 'r1' }), { trends: { data, note: null } });
    assert.match(md, /### Rising searches[\s\S]*\| Search \| Interest \(0–100\) \| Change \|[\s\S]*\| `yeni arama` \| 20 \| Breakout \|[\s\S]*### Top searches[\s\S]*\| `en çok` \| 100 \| -50% \|/);
    assert.match(md, /\*\*Period:\*\* 2026-11-13 to 2026-12-13/);
    assert.match(md, /\*\*Region:\*\* TR/);
    assert.match(md, /not a count of searches, and it cannot be compared with Search Console or Bing numbers/);
    assert.equal(viewTrends(null), null);
  });

  it('lists the first 25 of a long list, and says when the stored import could not be read', () => {
    const rows = Array.from({ length: 30 }, (_, i) => ({ query: `arama ${String(i).padStart(2, '0')}`, interest: 100 - i, change: 1 }));
    const view = viewTrends({ data: trendsImport([trendsList('top', rows)]), note: null });
    assert.equal(view?.lists[0].rows.length, 25);
    assert.match(view?.lists[0].notes[0] ?? '', /The first 25 of 30 searches are listed/);
    const damaged = viewTrends({ data: null, note: TRENDS_UNREADABLE });
    assert.deepEqual(damaged?.lists, []);
    const run = makeRun({ run_id: 'r1' });
    assert.ok(renderMarkdown(run, { trends: { data: null, note: TRENDS_UNREADABLE } }).includes('## Related searches (Google Trends)'));
    assert.match(renderHtml(run, { trends: { data: null, note: TRENDS_UNREADABLE } }), /<section id="related-searches">[\s\S]*is damaged or was not written by Seekwide/);
    assert.throws(() => renderMarkdown(run, { trends: { data: { source: 'bing_keyword_research', lists: [] }, note: null } }), TypeError);
  });
});
