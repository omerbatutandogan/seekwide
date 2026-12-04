// The "Progress over time" section: scores and findings of saved audits of one site, from the saved runs only.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildReport } from '../../plugin/server/src/report/model.js';
import { renderHtml } from '../../plugin/server/src/report/html.js';
import { renderMarkdown } from '../../plugin/server/src/report/markdown.js';
import { PROGRESS_NOTE, progressRun, siteOf, viewProgress } from '../../plugin/server/src/report/progress.js';
import { makeRun } from '../helpers/run-factory.js';
import { assertSafeHtml, assertSafeMarkdown } from './safety.js';

/** @param {string} runId @param {string} createdAt @param {object} [extra] */
const runAt = (runId, createdAt, extra = {}) => makeRun({ run_id: runId, created_at: createdAt, ...extra });

const first = runAt('2026-10-01T09-00-00Z', '2026-10-01T09:00:00.000Z', {
  modules: { seo: { score: 61, coverage: 1, checks_total: 34, checks_run: 34, checks_skipped: 0, note: null } },
});
const second = runAt('2026-11-01T09-00-00Z', '2026-11-01T09:00:00.000Z');
const third = runAt('2026-12-01T09-00-00Z', '2026-12-01T09:00:00.000Z', {
  rules_version: '9.9.9',
  modules: {
    seo: { score: 84, coverage: 1, checks_total: 34, checks_run: 34, checks_skipped: 0, note: null },
    links: { score: 90, coverage: 1, checks_total: 10, checks_run: 10, checks_skipped: 0, note: null },
    ai: { score: null, coverage: 1, checks_total: 6, checks_run: 6, checks_skipped: 0, note: null, count: { passed: 4, of: 6 } },
  },
});

test('fewer than two audits give no section', () => {
  assert.equal(viewProgress([], { total: 0, unreadable: 0 }), null);
  assert.equal(viewProgress([progressRun(third)], { total: 1, unreadable: 0 }), null);
});

test('rows run oldest first; columns are the modules of the rendered run, with counts as counts and n/a where a module did not run', () => {
  const view = viewProgress([first, second, third].map(progressRun), { total: 3, unreadable: 0 });
  assert.ok(view);
  assert.equal(view.note, PROGRESS_NOTE);
  assert.deepEqual(view.columns.length, 3);
  assert.deepEqual(view.rows.map((row) => [row.date, row.current, row.cells]), [
    ['2026-10-01', false, ['61', 'n/a', 'n/a']],
    ['2026-11-01', false, ['78', '88', 'n/a']],
    ['2026-12-01', true, ['84', '90', '4 of 6']],
  ]);
  assert.equal(view.rows[2].findings, String(third.findings.length));
});

test('the caveats name a changed rule set, a changed page budget, another start URL, older audits left out and unreadable runs', () => {
  const other = runAt('2026-11-15T09-00-00Z', '2026-11-15T09:00:00.000Z', { start_url: 'https://example.test/blog/', crawl: { max_pages: 100 } });
  const view = viewProgress([first, second, other, third].map(progressRun), { total: 7, unreadable: 1 });
  assert.ok(view);
  const notes = view.notes.join('\n');
  assert.match(notes, /The rule set changed from .+ to 9\.9\.9 at run 2026-12-01T09-00-00Z, so some changes from that run on come from changed checks, not from changes to the site\./);
  assert.match(notes, /The page budget was not the same in every audit \(25, 100 pages\)/);
  assert.match(notes, /Run 2026-11-15T09-00-00Z started from another URL than/);
  assert.match(notes, /2 older audits of this site are not shown\./);
  assert.match(notes, /1 saved run could not be read and is left out\./);
  assert.equal(viewProgress([second, third].map(progressRun), { total: 2, unreadable: 0 })?.notes.length, 1, 'only the rule set changed');
});

test('siteOf compares runs by host', () => {
  assert.equal(siteOf('https://www.example.test/a?b=1'), 'www.example.test');
  assert.equal(siteOf('not a url'), 'not a url');
});

test('the report shows the section only when the progress option is given, and it must end with the rendered run', () => {
  assert.equal(buildReport(third).progress, null);
  const progress = { runs: [first, second, third].map(progressRun), total: 3, unreadable: 0 };
  assert.equal(buildReport(third, { progress }).progress?.rows.length, 3);
  assert.throws(() => buildReport(second, { progress }), /The progress history must end with run 2026-11-01T09-00-00Z/);
  assert.throws(() => buildReport(third, { progress: { runs: 'no' } }), /progress must be \{runs, total, unreadable\}/);

  const md = renderMarkdown(third, { progress });
  assert.match(md, /^## Progress over time$/m);
  assert.match(md, /^\| 2026-12-01 \(this audit\) \| `2026-12-01T09-00-00Z` \| \d+ \| 84 \| 90 \| 4 of 6 \|$/m);
  assert.ok(md.indexOf('## Progress over time') < md.indexOf('## Method'));
  assertSafeMarkdown(md);
  const out = renderHtml(third, { progress });
  assert.match(out, /<section id="progress"><h2>Progress over time<\/h2>/);
  assert.match(out, /<a href="#progress">Progress over time<\/a>/);
  assertSafeHtml(out);
  assert.doesNotMatch(renderMarkdown(third), /Progress over time/);
  assert.doesNotMatch(renderHtml(third), /id="progress"/);
});
