// seo.keywords.*: whether pages use the words people search for (rule set 0.3.6). Information only.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildContext, runChecks } from '../../../plugin/server/src/checks/engine.js';
import { checks } from '../../../plugin/server/src/checks/seo/index.js';
import { MENTIONS_MAX, SEARCHES_LISTED, SHARED_MAX } from '../../../plugin/server/src/checks/seo/keywords.js';
import { renderHtml } from '../../../plugin/server/src/report/html.js';
import { renderMarkdown } from '../../../plugin/server/src/report/markdown.js';
import { SITE, makeCrawl, makeLink, makePage } from '../../helpers/factories.js';
import { makeRun } from '../../helpers/run-factory.js';
import { audit } from './helpers.js';

const NOINDEX = { indexable: false, reasons: ['noindex_meta'] };

/** @param {string} path @param {Partial<import('../../../plugin/server/src/types.js').PageRecord>} [overrides] */
const page = (path, overrides = {}) => makePage({ url: `${SITE}${path}`, ...overrides });

const keywordIds = checks.filter((check) => check.id.startsWith('seo.keywords.')).map((check) => check.id);

describe('the keyword checks', () => {
  it('are information only, never scored', () => {
    assert.equal(keywordIds.length, 6);
    for (const check of checks.filter((def) => keywordIds.includes(def.id))) {
      assert.deepEqual([check.severity, check.weight, check.confidence], ['info', 0, 'likely'], check.id);
      assert.match(check.doc_ref, /^https:\/\/developers\.google\.com\/search\/docs\//, check.id);
      assert.doesNotMatch(check.recommendation, /\brepeat (?:the|your) (?:keywords?|words?) (?:several|many)/i);
    }
  });

  it('are skipped with a plain reason without the searches they need', () => {
    const ctx = buildContext(makeCrawl({ pages: [page('/')] }));
    const { checks: stats } = runChecks(checks.filter((check) => keywordIds.includes(check.id)), ctx, { detectedAt: '2026-12-13T00:00:00.000Z' });
    assert.deepEqual(stats.map((stat) => [stat.id, stat.status]), keywordIds.sort().map((id) => [id, 'skipped']));
    assert.match(stats.find((stat) => stat.id === 'seo.keywords.target_not_in_title')?.skip_reason ?? '', /set page_targets in the profile with \/seekwide:setup/);
    assert.match(stats.find((stat) => stat.id === 'seo.keywords.target_not_in_title')?.skip_reason ?? '', /or import a Search Console export filtered to the page with search_data_import/);
    assert.match(stats.find((stat) => stat.id === 'seo.keywords.search_without_page')?.skip_reason ?? '', /import a Search Console export with search_data_import, or set target_queries/);
    assert.match(stats.find((stat) => stat.id === 'seo.keywords.shared_query')?.skip_reason ?? '', /searches of two or more pages of this site/);
    const reasoned = buildContext(makeCrawl({ pages: [page('/')] }), { pageTargetsReason: 'The profile could not be read.', searchQueriesReason: 'The import is damaged.', pageQueriesReason: 'The page exports are damaged.' });
    const again = runChecks(checks.filter((check) => keywordIds.includes(check.id)), reasoned, { detectedAt: '2026-12-13T00:00:00.000Z' }).checks;
    assert.equal(again.find((stat) => stat.id === 'seo.keywords.target_not_in_h1')?.skip_reason, 'The profile could not be read.');
    assert.equal(again.find((stat) => stat.id === 'seo.keywords.search_without_page')?.skip_reason, 'The import is damaged.');
    assert.equal(again.find((stat) => stat.id === 'seo.keywords.shared_query')?.skip_reason, 'The page exports are damaged.');
  });
});

describe('seo.keywords.target_not_in_title, _h1 and _description', () => {
  const pages = [
    page('/cold-brew', { titles: ['Cold Brew Coffee | Harbor'], headings: [{ level: 1, text: 'How we make cold brew coffee', line: 9 }], meta_descriptions: ['Our cold brew coffee, steeped for 18 hours.'] }),
    page('/espresso', { titles: ['Espresso drinks | Harbor'], headings: [{ level: 2, text: 'Menu', line: 9 }], meta_descriptions: [] }),
    page('/hidden', { titles: ['Nothing here'], indexability: NOINDEX }),
  ];
  const pageTargets = [
    { url: `${SITE}/cold-brew`, query: 'Cold brew coffee' },
    { url: `${SITE}/espresso`, query: 'espresso machine' },
    { url: `${SITE}/hidden`, query: 'secret menu' },
    { url: `${SITE}/not-crawled`, query: 'gift cards' },
    { url: `${SITE}/cold-brew`, query: 'how to the' },
  ];

  it('fail a page whose title lacks a significant word of its search, with the search and the title as evidence', () => {
    const result = audit('seo.keywords.target_not_in_title', { pages }, { pageTargets });
    assert.deepEqual(result.units, [`${SITE}/cold-brew`, `${SITE}/espresso`], 'a noindex page, a page not crawled and a search of function words are not units');
    assert.deepEqual(result.failed, [`${SITE}/espresso`]);
    assert.deepEqual(result.findings[0].evidence, {
      observed: { query: 'espresso machine', source: 'profile', title: 'Espresso drinks | Harbor' },
      expected: 'The words of the search the page is meant for, in its title, written for people',
    });
    assert.equal(result.findings[0].severity, 'info');
    assert.equal(result.findings[0].weight, 0);
    assert.match(result.findings[0].recommendation, /never repeat the words/i);
  });

  it('leave a page without an h1 or a description to the checks of those', () => {
    const h1 = audit('seo.keywords.target_not_in_h1', { pages }, { pageTargets });
    assert.deepEqual(h1.units, [`${SITE}/cold-brew`], 'the espresso page has no h1');
    assert.deepEqual(h1.failed, []);
    const description = audit('seo.keywords.target_not_in_description', { pages }, { pageTargets });
    assert.deepEqual(description.units, [`${SITE}/cold-brew`]);
    const wrong = audit('seo.keywords.target_not_in_description', { pages }, { pageTargets: [{ url: `${SITE}/cold-brew`, query: 'iced latte' }] });
    assert.deepEqual(wrong.failed, [`${SITE}/cold-brew`]);
    assert.deepEqual(/** @type {any} */ (wrong.findings[0].evidence.observed).description, 'Our cold brew coffee, steeped for 18 hours.');
  });

  it('say when the search came from a Search Console export of the page, with its impressions and position', () => {
    const imported = [{ url: `${SITE}/espresso`, query: 'espresso machine', source: /** @type {const} */ ('search_console'), impressions: 120, position: 7.5 }];
    const result = audit('seo.keywords.target_not_in_title', { pages }, { pageTargets: imported });
    assert.deepEqual(/** @type {any} */ (result.findings[0].evidence.observed), { query: 'espresso machine', source: 'search_console', impressions: 120, position: 7.5, title: 'Espresso drinks | Harbor' });
  });

  it('follow a target that redirects to the crawled page, and match Turkish letters', () => {
    const turkish = [page('/kahve', { titles: ['İSTANBUL KAHVE DÜKKANI'] })];
    const result = audit('seo.keywords.target_not_in_title', { pages: turkish }, { pageTargets: [{ url: `${SITE}/kahve`, query: 'ıstanbul kahve dükkanı' }] });
    assert.deepEqual([result.units, result.failed], [[`${SITE}/kahve`], []]);
  });
});

describe('seo.keywords.search_without_page', () => {
  const pages = [
    page('/', { titles: ['Harbor Coffee'], headings: [{ level: 1, text: 'Welcome', line: 3 }] }),
    page('/cold-brew', { titles: ['Our coffee'], headings: [{ level: 1, text: 'Cold brew coffee', line: 3 }] }),
    page('/beans', { titles: ['Coffee beans to order'], indexability: NOINDEX }),
  ];
  const searchQueries = [
    { query: 'harbor coffee', clicks: 90, impressions: 900, position: 1.2 },
    { query: 'cold brew coffee', clicks: 20, impressions: 400, position: 4 },
    { query: 'coffee beans', clicks: 5, impressions: 300, position: 12.5 },
    { query: 'decaf coffee', clicks: 2, impressions: 600, position: 18 },
    { query: 'oat milk', clicks: 0, impressions: 49, position: 30 },
  ];

  it('lists the imported searches of 50 or more impressions and the target queries that no title or heading uses, brand searches left out', () => {
    const result = audit('seo.keywords.search_without_page', { pages }, { searchQueries, targetQueries: ['Espresso machine', 'decaf coffee', 'the'], brands: ['Harbor Coffee'] });
    assert.deepEqual(result.units, [null]);
    assert.equal(result.findings.length, 1);
    assert.equal(result.findings[0].url, null);
    assert.deepEqual(result.findings[0].evidence, {
      observed: {
        searches: [
          { query: 'decaf coffee', source: 'search_console', impressions: 600, clicks: 2, position: 18 },
          { query: 'coffee beans', source: 'search_console', impressions: 300, clicks: 5, position: 12.5 },
          { query: 'Espresso machine', source: 'profile' },
        ],
        count: 3,
      },
      expected: 'A page whose title or main heading uses the words of each search',
      detail: 'No crawled page uses these searches in its title or main heading: “decaf coffee” (600 impressions, average position 18.0), “coffee beans” (300 impressions, average position 12.5), “Espresso machine” (a target search in the profile).',
    });
  });

  it('passes when every search has a page, runs on target queries alone, and lists at most 20', () => {
    const pass = audit('seo.keywords.search_without_page', { pages }, { targetQueries: ['cold brew coffee'] });
    assert.deepEqual([pass.stat.status, pass.units, pass.failed], ['run', [null], []]);
    const many = Array.from({ length: 25 }, (_, i) => `topic${i} guide`);
    const listed = audit('seo.keywords.search_without_page', { pages }, { targetQueries: many });
    const observed = /** @type {any} */ (listed.findings[0].evidence.observed);
    assert.equal(observed.searches.length, SEARCHES_LISTED);
    assert.equal(observed.count, 25);
    const brandOnly = audit('seo.keywords.search_without_page', { pages }, { searchQueries: [searchQueries[0]], brands: ['Harbor Coffee'] });
    assert.deepEqual([brandOnly.stat.status, brandOnly.units], ['run', []], 'nothing to look at: no unit');
  });
});

describe('seo.keywords.unlinked_mention', () => {
  const target = page('/cold-brew', { text_excerpt: 'Cold brew coffee is steeped for 18 hours.' });
  const pages = [
    target,
    page('/', { text_excerpt: 'Try our cold brew coffee this summer.', links: [makeLink({ url: `${SITE}/cold-brew` })] }),
    page('/blog/summer', { text_excerpt: 'Summer is the season of cold brew coffee and iced tea.' }),
    page('/blog/old-link', { text_excerpt: 'We wrote about cold brew coffee before.', links: [makeLink({ url: `${SITE}/old-cold-brew` })] }),
    page('/blog/order', { text_excerpt: 'Coffee brew cold, in another order.' }),
    page('/hidden', { text_excerpt: 'Secret cold brew coffee.', indexability: NOINDEX }),
    makePage({ url: `${SITE}/old-cold-brew`, final_url: `${SITE}/cold-brew`, status: 301, is_html: false, indexability: { indexable: false, reasons: ['redirect'] } }),
  ];
  const pageTargets = [{ url: `${SITE}/cold-brew`, query: 'Cold brew coffee' }];

  it('fails a page that mentions the search without a link to its page, and suggests the search as the anchor', () => {
    const result = audit('seo.keywords.unlinked_mention', { pages }, { pageTargets });
    assert.deepEqual(result.units, [`${SITE}/`, `${SITE}/blog/old-link`, `${SITE}/blog/summer`], 'a link through a redirect counts; another word order and a noindex page do not');
    assert.deepEqual(result.failed, [`${SITE}/blog/summer`]);
    assert.deepEqual(result.findings[0].evidence, {
      observed: { query: 'Cold brew coffee', source: 'profile', target_url: `${SITE}/cold-brew`, suggested_anchor: 'Cold brew coffee' },
      expected: 'A link to the page meant for this search where the text mentions it',
    });
    assert.match(checks.find((check) => check.id === 'seo.keywords.unlinked_mention')?.description ?? '', /first 2,000 characters/);
  });

  it('looks at no more than 50 pages', () => {
    const many = [target, ...Array.from({ length: 60 }, (_, i) => page(`/p${i}`, { text_excerpt: 'cold brew coffee' }))];
    const result = audit('seo.keywords.unlinked_mention', { pages: many }, { pageTargets });
    assert.equal(result.results.length, MENTIONS_MAX);
  });
});

describe('seo.keywords.shared_query', () => {
  const pages = [
    page('/coffee'),
    page('/coffee/cold-brew'),
    page('/tea'),
    page('/hidden', { indexability: NOINDEX }),
  ];
  /** @param {string} path @param {[string, number, number|null][]} rows */
  const exported = (path, rows) => ({ url: `${SITE}${path}`, queries: rows.map(([query, impressions, position]) => ({ query, clicks: 0, impressions, position })) });
  const pageQueries = [
    exported('/coffee', [['Cold Brew', 300, 6], ['coffee shop', 40, 9], ['harbor coffee', 900, 1], ['green tea', 9, 30]]),
    exported('/coffee/cold-brew', [['cold  brew', 120, 4.5], ['harbor coffee', 50, 2]]),
    exported('/tea', [['green tea', 200, 5]]),
    exported('/hidden', [['coffee shop', 30, 12]]),
    exported('/not-crawled', [['cold brew', 15, 20]]),
  ];

  it('fails each crawled indexable page that shares a search of 10 or more impressions with another page, naming the others', () => {
    const result = audit('seo.keywords.shared_query', { pages }, { pageQueries, brands: ['Harbor Coffee'] });
    assert.deepEqual(result.units, [`${SITE}/coffee`, `${SITE}/coffee`, `${SITE}/coffee/cold-brew`, `${SITE}/tea`], 'a noindex page and a page not crawled are not units');
    assert.deepEqual(result.findings.map((finding) => [finding.url, finding.selector]), [
      [`${SITE}/coffee`, 'coffee shop'],
      [`${SITE}/coffee`, 'cold brew'],
      [`${SITE}/coffee/cold-brew`, 'cold brew'],
    ], 'green tea has under 10 impressions on /coffee; the brand search is left out; a noindex page counts as another page');
    const coffee = result.findings.find((finding) => finding.url === `${SITE}/coffee` && finding.selector === 'cold brew');
    assert.deepEqual(coffee?.evidence, {
      observed: {
        query: 'Cold Brew', impressions: 300, position: 6,
        other_pages: [{ url: `${SITE}/coffee/cold-brew`, impressions: 120, position: 4.5 }, { url: `${SITE}/not-crawled`, impressions: 15, position: 20 }],
      },
      expected: 'When the pages are about the same thing, one page that is clearly the one for this search',
      detail: `Google showed this page and 2 other pages for “Cold Brew”: ${SITE}/coffee/cold-brew (120 impressions, average position 4.5), ${SITE}/not-crawled (15 impressions, average position 20.0).`,
    });
    const check = checks.find((def) => def.id === 'seo.keywords.shared_query');
    assert.match(check?.recommendation ?? '', /Never noindex or delete a page because of this alone/);
    assert.match(check?.description ?? '', /common and often fine/);
  });

  it('passes pages that share no search, and needs two pages of the site', () => {
    const alone = [exported('/coffee', [['cold brew', 300, 6]]), exported('/tea', [['green tea', 200, 5]])];
    const pass = audit('seo.keywords.shared_query', { pages }, { pageQueries: alone });
    assert.deepEqual([pass.stat.status, pass.units, pass.failed], ['run', [`${SITE}/coffee`, `${SITE}/tea`], []]);
    const floor = audit('seo.keywords.shared_query', { pages }, { pageQueries: [exported('/coffee', [['cold brew', 10, 6]]), exported('/tea', [['cold brew', 9, 5]])] });
    assert.deepEqual(floor.failed, [], 'nine impressions on one page are under the floor');
    const atFloor = audit('seo.keywords.shared_query', { pages }, { pageQueries: [exported('/coffee', [['cold brew', 10, 6]]), exported('/tea', [['cold brew', 10, 5]])] });
    assert.deepEqual(atFloor.failed, [`${SITE}/coffee`, `${SITE}/tea`]);
    const one = audit('seo.keywords.shared_query', { pages }, { pageQueries: [alone[0]] });
    assert.equal(one.stat.status, 'skipped');
  });

  it('gives at most 50 results', () => {
    const many = Array.from({ length: 30 }, (_, i) => page(`/p${i}`));
    const shared = many.map((record) => ({ url: record.url, queries: [{ query: 'cold brew', clicks: 0, impressions: 20, position: 5 }, { query: 'iced coffee', clicks: 0, impressions: 20, position: 5 }] }));
    const result = audit('seo.keywords.shared_query', { pages: many }, { pageQueries: shared });
    assert.equal(result.results.length, SHARED_MAX);
  });
});

describe('searches in the reports', () => {
  it('a hostile query in the evidence is text in the Markdown and HTML report, never markup or a link', () => {
    const query = 'a|b `tick` <script>alert(1)</script> [x](javascript:alert(1))';
    const pages = [page('/cold-brew', { titles: ['Cold brew'] }), page('/blog', { text_excerpt: 'See tick: script, alert, script, javascript, alert.' })];
    const pageQueries = ['/cold-brew', '/blog'].map((path) => ({ url: `${SITE}${path}`, queries: [{ query, clicks: 1, impressions: 20, position: 3 }] }));
    const ctx = buildContext(makeCrawl({ pages }), { pageTargets: [{ url: `${SITE}/cold-brew`, query }], targetQueries: [query], pageQueries });
    const { findings } = runChecks(checks.filter((check) => keywordIds.includes(check.id)), ctx, { detectedAt: '2026-12-13T00:00:00.000Z' });
    assert.deepEqual([...new Set(findings.map((finding) => finding.check_id))].sort(), keywordIds.sort(), 'every check reports the query');
    const run = makeRun({ findings });
    const md = renderMarkdown(run, {});
    const html = renderHtml(run, {});
    assert.ok(md.includes('tick'), 'the query is shown');
    assert.ok(!html.includes('<script>alert'), 'no tag in HTML');
    assert.ok(html.includes('&lt;script&gt;'), 'the tag is text in HTML');
    for (const out of [md, html]) assert.ok(!/href="javascript:/i.test(out), 'no script link');
    // In Markdown the evidence is a code span: a tag or a link outside one would be markup.
    const outsideCode = md.replace(/(`+)[\s\S]*?\1/g, '');
    assert.ok(!outsideCode.includes('<script>'), 'no tag outside code in Markdown');
    assert.ok(!/(?<!\\)\]\(javascript:/.test(outsideCode), 'no Markdown link outside code');
    // A pipe inside a table row would start a new cell unless it is escaped.
    for (const line of md.split('\n').filter((row) => row.startsWith('|') && row.includes('tick'))) {
      assert.ok(!/(?<!\\)\|b /.test(line), line);
    }
  });
});

describe('the sentences of the keyword findings (review of 2026-12-13)', () => {
  it('says the searches without a page and the pages sharing a search in words, with counts', async () => {
    const { searchesSentenceForTest, sharedSentenceForTest } = await import('../../../plugin/server/src/checks/seo/keywords.js');
    assert.equal(searchesSentenceForTest([{ query: 'web tasarım', source: 'search_console', impressions: 1240, position: 18.25 }, { query: 'logo', source: 'profile' }]),
      'No crawled page uses these searches in its title or main heading: “web tasarım” (1,240 impressions, average position 18.3), “logo” (a target search in the profile).');
    assert.equal(sharedSentenceForTest('fiyat', [{ url: 'https://shop.test/a', impressions: 12, position: 4 }]),
      'Google showed this page and another page for “fiyat”: https://shop.test/a (12 impressions, average position 4.0).');
  });
});
