// The report's part on internal link suggestions: the findings of seo.keywords.unlinked_mention as a table. The search
// and the sentence are text of the profile, an export and the audited pages: shown as code, never as markup or a link.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { renderHtml } from '../../plugin/server/src/report/html.js';
import { INTERNAL_LINKS_CHECK, INTERNAL_LINKS_LISTED, INTERNAL_LINKS_NONE, INTERNAL_LINKS_NOTE, INTERNAL_LINKS_OLD_CRAWL, viewInternalLinks } from '../../plugin/server/src/report/internal-links.js';
import { renderMarkdown } from '../../plugin/server/src/report/markdown.js';
import { makeCheckStat, makeFinding, makeRun } from '../helpers/run-factory.js';

const SITE = 'https://example.test';

/**
 * A finding of seo.keywords.unlinked_mention as the check writes it.
 * @param {string} from @param {string} to @param {string} query
 * @param {{source?: 'profile'|'search_console', impressions?: number, sentence?: string|null, excerptOnly?: boolean}} [more]
 */
function mention(from, to, query, more = {}) {
  const { source = 'profile', impressions = 0, sentence = `We mention ${query} here.`, excerptOnly = false } = more;
  const observed = {
    query, ...(source === 'profile' ? { source } : { source, impressions, position: 7 }), target_url: `${SITE}${to}`, example_anchor: query,
    ...(sentence === null ? {} : { sentence }), ...(excerptOnly ? { excerpt_only: true } : {}),
  };
  return makeFinding({
    check_id: INTERNAL_LINKS_CHECK, module: 'seo', title: 'Page mentions a search without linking to its page', severity: 'info', weight: 0, impact: 1, effort: 1, confidence: 'likely',
    url: `${SITE}${from}`, selector: `${SITE}${to}`, evidence: { observed, expected: 'A link to the page meant for this search where the text mentions it' },
  });
}

/** @param {import('../../plugin/server/src/types.js').Finding[]} findings @param {'run'|'skipped'} [status] @param {string} [rules] */
const runWith = (findings, status = 'run', rules = '0.3.7') => makeRun({
  run_id: 'r1',
  rules_version: rules,
  findings,
  checks: [makeCheckStat({ id: INTERNAL_LINKS_CHECK, status, skip_reason: status === 'run' ? null : 'No page targets.', applicable: findings.length, passed: 0, failed: findings.length })],
});

/** @param {string} md */
const part = (md) => {
  const start = md.indexOf('## Internal link suggestions');
  return start === -1 ? null : md.slice(start, md.indexOf('\n## ', start + 1));
};

describe('the internal link suggestions part', () => {
  it('lists each page to edit, the page to link to, the search and the sentence, after the keyword parts', () => {
    const run = runWith([mention('/blog/summer', '/cold-brew', 'cold brew coffee', { sentence: 'Summer is the season of cold brew coffee.' })]);
    const md = renderMarkdown(run, {});
    assert.match(md, /\| Page to edit \| Link to \| Search \| Where the page mentions it \|\n\|---\|---\|---\|---\|\n\| <https:\/\/example\.test\/blog\/summer> \| <https:\/\/example\.test\/cold-brew> \| `cold brew coffee` \| `Summer is the season of cold brew coffee\.` \|/);
    assert.ok(md.includes('vary the words so each link reads naturally'));
    const withTrends = renderMarkdown(run, { trends: { data: null, note: 'The stored import is damaged.' } });
    assert.ok(withTrends.indexOf('## Related searches (Google Trends)') < withTrends.indexOf('## Internal link suggestions'), 'after the keyword parts');
    const html = renderHtml(run, {});
    assert.match(html, /<section id="internal-link-suggestions"><h2>Internal link suggestions<\/h2>/);
    assert.ok(html.includes('<td><code>Summer is the season of cold brew coffee.</code></td>'));
    assert.ok(html.includes('href="#internal-link-suggestions"'), 'named in the contents');
  });

  it('is left out when the check did not run, and says so in one line when it found nothing', () => {
    assert.equal(viewInternalLinks(runWith([], 'skipped')), null);
    assert.equal(viewInternalLinks(makeRun({ run_id: 'r1' })), null, 'a run without the check, such as one made before it existed');
    assert.equal(part(renderMarkdown(runWith([], 'skipped'), {})), null);
    assert.ok(!renderHtml(runWith([], 'skipped'), {}).includes('internal-link-suggestions'));
    assert.deepEqual(viewInternalLinks(runWith([])), { supplied: viewInternalLinks(runWith([]))?.supplied, rows: [], notes: [INTERNAL_LINKS_NONE] });
    const md = /** @type {string} */ (part(renderMarkdown(runWith([]), {})));
    assert.ok(md.includes(INTERNAL_LINKS_NONE) && !md.includes('| Page to edit'));
  });

  it('puts the profile\'s targets first, then the most impressions, then by address, and shows at most 25', () => {
    const findings = [
      mention('/b', '/tea', 'green tea', { source: 'search_console', impressions: 40 }),
      mention('/a', '/beans', 'coffee beans', { source: 'search_console', impressions: 900 }),
      mention('/z', '/mugs', 'travel mug'),
      mention('/c', '/beans', 'coffee beans', { source: 'search_console', impressions: 900 }),
      mention('/y', '/cups', 'paper cups'),
      ...Array.from({ length: 30 }, (_, i) => mention(`/p${String(i).padStart(2, '0')}`, '/filters', 'paper filters', { source: 'search_console', impressions: 5 })),
    ];
    const view = /** @type {NonNullable<ReturnType<typeof viewInternalLinks>>} */ (viewInternalLinks(runWith(findings)));
    assert.equal(view.rows.length, INTERNAL_LINKS_LISTED);
    assert.deepEqual(view.rows.slice(0, 6).map((row) => [row.from, row.to]), [
      [`${SITE}/y`, `${SITE}/cups`], [`${SITE}/z`, `${SITE}/mugs`],
      [`${SITE}/a`, `${SITE}/beans`], [`${SITE}/c`, `${SITE}/beans`],
      [`${SITE}/b`, `${SITE}/tea`],
      [`${SITE}/p00`, `${SITE}/filters`],
    ]);
    assert.deepEqual(view.notes, ['And 10 more: the findings of seo.keywords.unlinked_mention list them all.', INTERNAL_LINKS_NOTE]);
    assert.match(renderMarkdown(runWith(findings), {}), /- And 10 more: the findings of seo\.keywords\.unlinked\\_mention list them all\./);
  });

  it('shows — when the run has no sentence, and says the audit is old only when its rule set is older than 0.3.7', () => {
    const old = viewInternalLinks(runWith([mention('/a', '/b', 'cold brew', { sentence: null })], 'run', '0.3.6'));
    assert.equal(old?.rows[0].sentence, '—');
    assert.match(old?.notes[0] ?? '', /before rule set 0\.3\.7/);
    const current = viewInternalLinks(runWith([mention('/a', '/b', 'cold brew', { sentence: null })], 'run', '0.3.7'));
    assert.ok(!current?.notes.some((note) => /0\.3\.7|older|before rule set/.test(note)), String(current?.notes));
    assert.match(current?.notes[0] ?? '', /could not be placed/);
    assert.match(renderMarkdown(runWith([mention('/a', '/b', 'cold brew', { sentence: null })]), {}), /\| `cold brew` \| — \|/);
  });

  it('says when the crawl was made before rule set 0.3.7, so only the start of each page was read', () => {
    const view = viewInternalLinks(runWith([mention('/a', '/b', 'cold brew', { excerptOnly: true })]));
    assert.deepEqual(view?.notes, [INTERNAL_LINKS_OLD_CRAWL, INTERNAL_LINKS_NOTE]);
    assert.ok(renderMarkdown(runWith([mention('/a', '/b', 'cold brew', { excerptOnly: true })]), {}).includes('crawl again for complete suggestions'));
    assert.ok(!viewInternalLinks(runWith([mention('/a', '/b', 'cold brew')]))?.notes.includes(INTERNAL_LINKS_OLD_CRAWL));
  });

  it('shows hostile text of the page and the profile as code in both reports, never as a link, markup or hidden text', () => {
    const hostile = [
      'Click [here](javascript:alert(1)) for cold brew',
      'Visit www.evil-example.test or https://evil-example.test/x for cold brew',
      'a | b cold brew | c',
      'tick ` and `` ticks cold brew',
      '<script>alert(1)</script> cold brew',
      'cold brew \u202egnp.exe\u0007 user@mail.test',
    ];
    const findings = hostile.map((text, i) => mention(`/p${i}`, '/cold-brew', `${text} query`, { sentence: text }));
    const run = runWith(findings);
    const md = renderMarkdown(run, {});
    const html = renderHtml(run, {});
    const table = /** @type {string} */ (part(md)).split('\n').filter((line) => line.startsWith('| '));
    assert.equal(table.length, hostile.length + 1);
    // Every row keeps its four cells: no pipe of the text ends a cell.
    for (const line of table) assert.equal(line.match(/(?<!\\)\|/g)?.length, 5, line);
    const outside = /** @type {string} */ (part(md)).replace(/(`+)[\s\S]*?\1/g, '').replace(/<https:\/\/example\.test\/[^>]*>/g, '');
    assert.ok(!/evil-example|mail\.test|javascript:|<script/i.test(outside), 'nothing of the text outside code spans');
    assert.ok(!/(?<!\\)\]\(javascript:/.test(outside));
    assert.ok(md.includes('`<script>alert(1)</script> cold brew`'));
    assert.ok(!html.includes('<script>alert'));
    assert.ok(html.includes('<code>&lt;script&gt;alert(1)&lt;/script&gt; cold brew</code>'));
    assert.ok(!/href="[^"]*evil-example/i.test(html) && !/href="javascript:/i.test(html));
    for (const out of [md, html]) assert.ok(!/[\u202e\u0007]/.test(out), 'no direction override or control character');
    assert.equal(renderMarkdown(run, {}), md);
  });

  it('reads a damaged run file without failing: rows without both addresses are left out, other values become text', () => {
    const broken = [
      { ...mention('/a', '/b', 'cold brew'), url: null },
      { ...mention('/c', '/d', 'cold brew'), evidence: { observed: 'not an object' } },
      { ...mention('/e', '/f', 'cold brew'), evidence: { observed: { target_url: `${SITE}/f`, query: 42, sentence: ['x'], impressions: 'many' } } },
    ];
    const view = viewInternalLinks(runWith(/** @type {any} */ (broken)));
    assert.deepEqual(view?.rows, [{ from: `${SITE}/e`, to: `${SITE}/f`, query: '', sentence: '—' }]);
    assert.doesNotThrow(() => renderHtml(runWith(/** @type {any} */ (broken)), {}));
  });
});
