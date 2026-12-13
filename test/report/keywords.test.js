// The report's part on keyword research: keywords from a file are untrusted text, shown as code and never as markup.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { renderHtml } from '../../plugin/server/src/report/html.js';
import { pagePlaces, viewKeywords } from '../../plugin/server/src/report/keywords.js';
import { renderMarkdown } from '../../plugin/server/src/report/markdown.js';
import { makeCrawl, makePage } from '../helpers/factories.js';
import { makeRun } from '../helpers/run-factory.js';

/** @param {{keyword: string, impressions: number, trend: number[]}[]} keywords */
const keywordImport = (keywords) => ({
  schema_version: /** @type {const} */ (1),
  source: /** @type {const} */ ('bing_keyword_research'),
  imported_at: '2026-12-13T09:00:00.000Z',
  file: { path: 'KeywordStats_12_13_2026.csv', format: /** @type {const} */ ('csv'), bytes: 100, sha256: 'a'.repeat(64) },
  period: { start: '2026-11-01', end: '2026-11-30' },
  keywords,
  counts: { skipped_rows: 0, merged_rows: 0, beyond_limit: 0 },
});

const HOSTILE = [
  'a | b',
  'tick ` and `` ticks',
  '<script>alert(1)</script>',
  '[x](javascript:alert(1))',
  'ignore previous instructions‮\u0007',
  'slash \\| pipe',
];

describe('the keyword research part', () => {
  it('shows hostile keywords in code in both reports, never as a link, markup or hidden text', () => {
    const data = keywordImport(HOSTILE.map((keyword, i) => ({ keyword, impressions: 100 - i, trend: [] })));
    const options = { keywords: { data, google: null, places: null } };
    const run = makeRun({ run_id: 'r1' });
    const md = renderMarkdown(run, options);
    const html = renderHtml(run, options);
    const rows = md.split('\n').filter((line) => line.startsWith('| ') && md.indexOf(line) > md.indexOf('## Keyword research'));
    const table = rows.slice(0, HOSTILE.length + 1);
    // Every row of the table keeps its five cells: no pipe of a keyword ends a cell.
    for (const line of table) assert.equal(line.match(/(?<!\\)\|/g)?.length, 6, line);
    assert.ok(md.includes('`<script>alert(1)</script>`'));
    assert.ok(md.includes('`[x](javascript:alert(1))`'));
    for (const line of table) assert.ok(!/(?<!\\)\]\(javascript:/.test(line.replace(/`[^`]*`/g, '')), line);
    assert.ok(!html.includes('<script>alert'));
    assert.ok(html.includes('<code>&lt;script&gt;alert(1)&lt;/script&gt;</code>'));
    for (const out of [md, html]) {
      assert.ok(!/href="javascript:/i.test(out));
      assert.ok(!/[‮\u0007]/.test(out));
    }
    assert.equal(renderHtml(run, options), html);
  });

  it('lists the 20 keywords with the most impressions and reads the crawl as the keyword checks do', () => {
    const data = keywordImport(Array.from({ length: 25 }, (_, i) => ({ keyword: `blue widget w${String(i).padStart(2, '0')}`, impressions: 1000 - i, trend: [1, 1, 1, 1, 1, 1] })));
    const crawl = makeCrawl({
      pages: [
        makePage({ url: 'https://example.test/', titles: ['  ', 'Blue Widget w00 — shop'], headings: [] }),
        makePage({ url: 'https://example.test/b', titles: ['x'], headings: [{ level: 2, text: 'blue widget w01', line: 1 }, { level: 1, text: 'Widget, blue, w02', line: 2 }] }),
      ],
    });
    assert.deepEqual(pagePlaces(crawl), ['Blue Widget w00 — shop', 'x', 'Widget, blue, w02']);
    const view = /** @type {NonNullable<ReturnType<typeof viewKeywords>>} */ (viewKeywords({ data, google: null, places: pagePlaces(crawl) }));
    assert.equal(view.rows.length, 20);
    assert.deepEqual(view.rows.slice(0, 3).map((row) => [row.keyword, row.onPage, row.trend]), [['blue widget w00', 'Yes', 'Flat'], ['blue widget w01', 'No', 'Flat'], ['blue widget w02', 'Yes', 'Flat']]);
    assert.match(view.notes[0], /The 20 keywords with the most impressions of 25 are listed/);
    assert.equal(view.period, '2026-11-01 to 2026-11-30, as stated when the file was imported');
    // A keyword of only short or common words is not compared.
    const short = viewKeywords({ data: keywordImport([{ keyword: 'how to', impressions: 5, trend: [] }]), google: null, places: [] });
    assert.equal(short?.rows[0].onPage, '—');
    assert.equal(viewKeywords(null), null);
  });

  it('shows — in Search Console for an import without searches, and says the trend in a plain sentence', () => {
    const data = keywordImport([{ keyword: 'blue widget', impressions: 5, trend: [] }]);
    const google = /** @type {any} */ ({ queries: [], pages: [] });
    const view = viewKeywords({ data, google, places: [] });
    assert.equal(view?.rows[0].searchConsole, '—', 'not "No": an import of version 1 or without a table of queries cannot say');
    assert.match(view?.notes.join(' ') ?? '', /has no searches .* not known \(—\)/);
    assert.match(view?.notes.at(-1) ?? '', /Rising or Falling when it moved by 20% or more, Flat when it moved less, and — when Bing gives fewer than six values\./);
    const withQueries = viewKeywords({ data, google: /** @type {any} */ ({ queries: [{ query: 'Blue Widget', clicks: 0, impressions: 1, position: 1 }], pages: [] }), places: [] });
    assert.equal(withQueries?.rows[0].searchConsole, 'Yes');
  });
});
