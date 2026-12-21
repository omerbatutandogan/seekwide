// seo.keywords.*: whether pages use the words people search for (rule set 0.3.6; whole pages and the sentence of a mention since 0.3.7). Information only.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildContext, runChecks } from '../../../plugin/server/src/checks/engine.js';
import { checks } from '../../../plugin/server/src/checks/seo/index.js';
import { EXCERPT_LIMIT, LONG_MENTION, MENTIONS_MAX, RESEARCHED_LISTED, SEARCHES_LISTED, SENTENCE_CHARS, SHARED_MAX, sentenceAround, shareFails } from '../../../plugin/server/src/checks/seo/keywords.js';
import { findPhrase, significantWords } from '../../../plugin/server/src/util/search-words.js';
import { renderHtml } from '../../../plugin/server/src/report/html.js';
import { renderMarkdown } from '../../../plugin/server/src/report/markdown.js';
import { buildReport } from '../../../plugin/server/src/report/model.js';
import { findingForModel } from '../../../plugin/server/src/tools/common.js';
import { SITE, makeCrawl, makeLink, makePage } from '../../helpers/factories.js';
import { makeRun } from '../../helpers/run-factory.js';
import { audit } from './helpers.js';

const NOINDEX = { indexable: false, reasons: ['noindex_meta'] };

/** @param {string} path @param {Partial<import('../../../plugin/server/src/types.js').PageRecord>} [overrides] */
const page = (path, overrides = {}) => makePage({ url: `${SITE}${path}`, ...overrides });

const keywordIds = checks.filter((check) => check.id.startsWith('seo.keywords.')).map((check) => check.id);

describe('the keyword checks', () => {
  it('are information only, never scored', () => {
    assert.equal(keywordIds.length, 7);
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
    assert.match(stats.find((stat) => stat.id === 'seo.keywords.researched_without_page')?.skip_reason ?? '', /import the Keyword Research export of Bing Webmaster Tools with search_data_import/);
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

  it('lists the target queries and the imported searches of 50 or more impressions that no title or heading uses, as text, the profile\'s first', () => {
    const result = audit('seo.keywords.search_without_page', { pages }, { searchQueries, targetQueries: ['Espresso machine', 'decaf coffee', 'the'], brands: ['Harbor Coffee'] });
    assert.deepEqual(result.units, [null]);
    assert.equal(result.findings.length, 1);
    assert.equal(result.findings[0].url, null);
    assert.deepEqual(result.findings[0].evidence, {
      observed: '“Espresso machine” (a target search in the profile); “decaf coffee” (a target search in the profile); “coffee beans” (300 impressions, average position 12.5)',
      expected: 'A page whose title or main heading uses the words of each search',
      detail: '3 searches; the profile\'s own come first.',
    }, 'a search both in the profile and in the import is the profile\'s; brand searches and searches under 50 impressions are left out');
  });

  it('passes when every search has a page, runs on target queries alone, and lists at most 10', () => {
    const pass = audit('seo.keywords.search_without_page', { pages }, { targetQueries: ['cold brew coffee'] });
    assert.deepEqual([pass.stat.status, pass.units, pass.failed], ['run', [null], []]);
    const many = Array.from({ length: 25 }, (_, i) => `topic${i} guide`);
    const imported = [{ query: 'loud searches', clicks: 0, impressions: 99999, position: 3 }];
    const listed = audit('seo.keywords.search_without_page', { pages }, { targetQueries: many, searchQueries: imported });
    const { observed, detail } = /** @type {any} */ (listed.findings[0].evidence);
    assert.equal(observed.split('; ').length, SEARCHES_LISTED + 1);
    assert.ok(observed.startsWith('“topic0 guide” (a target search in the profile); “topic1 guide”'), 'the profile\'s own come first, even before a search with many impressions');
    assert.ok(observed.endsWith('“topic9 guide” (a target search in the profile); and 16 more'));
    assert.equal(detail, '26 searches; the profile\'s own come first.');
    const one = audit('seo.keywords.search_without_page', { pages }, { searchQueries: [{ query: 'web tasarım', clicks: 0, impressions: 1240, position: 18.25 }, { query: 'logo', clicks: 0, impressions: 60, position: null }] });
    assert.equal(/** @type {any} */ (one.findings[0].evidence).observed, '“web tasarım” (1,240 impressions, average position 18.3); “logo” (60 impressions)');
    const brandOnly = audit('seo.keywords.search_without_page', { pages }, { searchQueries: [searchQueries[0]], brands: ['Harbor Coffee'] });
    assert.deepEqual([brandOnly.stat.status, brandOnly.units], ['run', []], 'nothing to look at: no unit');
  });

  it('keeps the first five long searches whole where findings_query and the reports clip the evidence', () => {
    const long = Array.from({ length: 10 }, (_, i) => `${String(i).padStart(2, '0')} ${'long search words '.repeat(6)}`.slice(0, 100));
    const listed = audit('seo.keywords.search_without_page', { pages }, { searchQueries: long.map((query, i) => ({ query, clicks: 0, impressions: 10_000_000 - i, position: 100.25 })) });
    const finding = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (listed.findings[0]));
    const forModel = /** @type {any} */ (findingForModel(finding)).evidence.observed;
    const [report] = buildReport(makeRun({ findings: listed.findings })).groups[0].shown[0].evidence;
    for (const text of [forModel, report.value]) {
      for (const query of long.slice(0, 5)) assert.ok(text.includes(`“${query}” (`), query);
    }
  });
});

describe('seo.keywords.researched_without_page', () => {
  const pages = [
    page('/', { titles: ['Harbor Coffee'], headings: [{ level: 1, text: 'Garden hose reels', line: 3 }] }),
    page('/hidden', { titles: ['Brass hose fitting'], indexability: NOINDEX }),
  ];
  /** @param {string} keyword @param {number} impressions @param {number[]} [trend] */
  const row = (keyword, impressions, trend = []) => ({ keyword, impressions, trend });

  it('lists the researched keywords no indexable page names, most impressions first, with Bing\'s figures and trend, as text', () => {
    const keywordResearch = [
      row('garden hose reel', 5120, [1, 1, 1, 2, 2, 2]),
      row('brass hose fitting', 2410, [50, 50, 50, 52, 52, 52]),
      row('garden hose reels', 2000),
      row('harbor coffee hose', 900),
      row('hose', 12400, [10, 10, 10, 5, 5, 5]),
      row('of to', 8000),
    ];
    const result = audit('seo.keywords.researched_without_page', { pages }, { keywordResearch, brands: ['Harbor Coffee'] });
    assert.deepEqual(result.units, [null]);
    assert.deepEqual(result.findings[0].evidence, {
      observed: '“garden hose reel” (Bing: 5,120 impressions, rising); “brass hose fitting” (Bing: 2,410 impressions, flat)',
      expected: 'A page whose title or main heading uses the words of each keyword that is about the site',
      detail: 'These are Bing\'s own estimates of impressions on Bing, for related keywords of which many may not be about the site; they are never compared with Search Console.',
    }, 'a keyword a heading uses, a brand search and one of only short or common words are left out; a noindex page does not count');
    assert.equal(result.findings[0].severity, 'info');
    assert.equal(result.findings[0].weight, 0);
  });

  it('passes when every keyword is used, and lists at most 10', () => {
    const pass = audit('seo.keywords.researched_without_page', { pages }, { keywordResearch: [row('Garden Hose Reels', 50)] });
    assert.deepEqual([pass.stat.status, pass.units, pass.failed], ['run', [null], []]);
    const many = Array.from({ length: 14 }, (_, i) => row(`topic${i} guide`, 1000 - i));
    const listed = /** @type {any} */ (audit('seo.keywords.researched_without_page', { pages }, { keywordResearch: many }).findings[0].evidence).observed;
    assert.equal(listed.split('; ').length, RESEARCHED_LISTED + 1);
    assert.ok(listed.endsWith('“topic9 guide” (Bing: 991 impressions); and 4 more'));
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

  it('fails a page that mentions the search without a link to its page, with the search as an example anchor', () => {
    const result = audit('seo.keywords.unlinked_mention', { pages }, { pageTargets });
    assert.deepEqual(result.units, [`${SITE}/`, `${SITE}/blog/old-link`, `${SITE}/blog/summer`], 'a link through a redirect counts; another word order and a noindex page do not');
    assert.deepEqual(result.failed, [`${SITE}/blog/summer`]);
    assert.deepEqual(result.findings[0].evidence, {
      observed: {
        query: 'Cold brew coffee', source: 'profile', target_url: `${SITE}/cold-brew`, example_anchor: 'Cold brew coffee',
        sentence: 'Summer is the season of cold brew coffee and iced tea.',
      },
      expected: 'A link to the page meant for this search where the text mentions it',
    });
    assert.match(checks.find((check) => check.id === 'seo.keywords.unlinked_mention')?.description ?? '', /outside navigation, its header and footer and complementary blocks, up to 50,000 characters/);
    assert.match(checks.find((check) => check.id === 'seo.keywords.unlinked_mention')?.description ?? '', /Pages in another language .* are never told to link to each other/);
    assert.match(checks.find((check) => check.id === 'seo.keywords.unlinked_mention')?.description ?? '', /one in a menu or footer too/);
    assert.match(checks.find((check) => check.id === 'seo.keywords.unlinked_mention')?.recommendation ?? '', /vary the words of the links .*never the same exact words on every link/);
  });

  it('looks at no more than 50 pages', () => {
    const many = [target, ...Array.from({ length: 60 }, (_, i) => page(`/p${i}`, { text_excerpt: 'cold brew coffee' }))];
    const result = audit('seo.keywords.unlinked_mention', { pages: many }, { pageTargets });
    assert.equal(result.results.length, MENTIONS_MAX);
  });

  /** Made-up filler of about 2,400 characters with no word of the search. */
  const FILLER = 'Our harbour shop opens early and closes late every day of the week. '.repeat(36);

  it('reads the whole page: a mention past the first 2,000 characters is found, with its sentence', () => {
    const long = `${FILLER}In winter we still sell cold brew coffee by the litre. Thank you.`;
    assert.ok(long.indexOf('cold brew') > 2000);
    const result = audit('seo.keywords.unlinked_mention', { pages: [target, page('/blog/long', { text_excerpt: long.slice(0, 2000), body_text: long })] }, { pageTargets });
    assert.deepEqual(result.failed, [`${SITE}/blog/long`]);
    assert.equal(/** @type {any} */ (result.findings[0].evidence).observed.sentence, 'In winter we still sell cold brew coffee by the litre.');
  });

  it('reads the excerpt of a page crawled before the whole text was kept', () => {
    const long = `${FILLER}In winter we still sell cold brew coffee by the litre.`;
    const old = page('/blog/old', { text_excerpt: long.slice(0, 2000) });
    delete old.body_text;
    assert.deepEqual(audit('seo.keywords.unlinked_mention', { pages: [target, old] }, { pageTargets }).units, [], 'the mention is past the excerpt');
    const early = page('/blog/early', { text_excerpt: 'Cold brew coffee, our summer drink. More below.' });
    delete early.body_text;
    const result = audit('seo.keywords.unlinked_mention', { pages: [target, early] }, { pageTargets });
    assert.deepEqual(result.failed, [`${SITE}/blog/early`]);
    const evidence = /** @type {any} */ (result.findings[0].evidence);
    assert.equal(evidence.observed.sentence, 'Cold brew coffee, our summer drink.');
    assert.equal(evidence.observed.excerpt_only, true, 'a finding read from the excerpt says so');
    assert.equal(evidence.limit, EXCERPT_LIMIT);
    const fresh = audit('seo.keywords.unlinked_mention', { pages: [target, page('/blog/new', { text_excerpt: 'Cold brew coffee here.' })] }, { pageTargets });
    assert.equal(/** @type {any} */ (fresh.findings[0].evidence).observed.excerpt_only, undefined);
    assert.equal(/** @type {any} */ (fresh.findings[0].evidence).limit, undefined);
  });

  it('never suggests a link between pages in different languages; a page without lang is compared with all', () => {
    const en = page('/cold-brew', { html_lang: 'en' });
    const pages = [
      en,
      page('/tr', { html_lang: 'tr', text_excerpt: 'Cold brew coffee menüde.' }),
      page('/tr/about', { html_lang: 'TR-tr', text_excerpt: 'Cold brew coffee hakkında.' }),
      page('/en-gb', { html_lang: 'en-GB', text_excerpt: 'Cold brew coffee in London.' }),
      page('/unknown', { html_lang: null, text_excerpt: 'Cold brew coffee somewhere.' }),
    ];
    assert.deepEqual(audit('seo.keywords.unlinked_mention', { pages }, { pageTargets }).failed, [`${SITE}/en-gb`, `${SITE}/unknown`]);
    const noLang = [{ ...en, html_lang: null }, ...pages.slice(1)];
    assert.equal(audit('seo.keywords.unlinked_mention', { pages: noLang }, { pageTargets }).failed.length, 4, 'a target without lang is compared with every page');
  });

  it('counts only failing pages toward the limit, shared between the targets in turn', () => {
    assert.deepEqual(shareFails([100, 3, 100]), [24, 3, 23]);
    assert.deepEqual(shareFails([0, 70]), [0, 50]);
    assert.deepEqual(shareFails([2, 2]), [2, 2]);
    const menu = makeLink({ url: `${SITE}/cold-brew`, text: 'Cold brew' });
    // The first target is linked from every page's menu; the second is mentioned on every page without a link.
    const many = Array.from({ length: 80 }, (_, i) => page(`/p${String(i).padStart(2, '0')}`, { text_excerpt: 'Cold brew coffee and iced tea latte.', links: [menu] }));
    const targets = [{ url: `${SITE}/cold-brew`, query: 'cold brew coffee' }, { url: `${SITE}/tea`, query: 'iced tea latte' }];
    const result = audit('seo.keywords.unlinked_mention', { pages: [target, page('/tea'), ...many] }, { pageTargets: targets });
    assert.equal(result.findings.length, MENTIONS_MAX, 'the passes of the first target use up nothing');
    assert.ok(result.findings.every((finding) => finding.selector === `${SITE}/tea`));
    assert.equal(result.results.filter((r) => r.status === 'pass').length, 80);
    const both = audit('seo.keywords.unlinked_mention', { pages: [target, page('/tea'), ...many.map((p) => ({ ...p, links: [] }))] }, { pageTargets: targets });
    assert.deepEqual(['/cold-brew', '/tea'].map((path) => both.findings.filter((finding) => finding.selector === `${SITE}${path}`).length), [25, 25]);
  });

  it('passes a page that already links to the target, from its menu too', () => {
    const menu = page('/blog/menu', { body_text: `${FILLER} Cold brew coffee is back.`, links: [makeLink({ url: `${SITE}/cold-brew`, text: 'Menu' })] });
    const result = audit('seo.keywords.unlinked_mention', { pages: [target, menu] }, { pageTargets });
    assert.deepEqual([result.units, result.failed], [[`${SITE}/blog/menu`], []]);
  });
});

describe('the sentence of a mention', () => {
  /** @param {string} text @param {string} query */
  const around = (text, query) => {
    const range = findPhrase(text, significantWords(query));
    return range === null ? null : sentenceAround(text, range);
  };

  it('maps folded words back to the text as written: Turkish letters, accents and punctuation between the words', () => {
    assert.equal(around("Menü. İSTANBUL'da soğuk-demleme, KAHVE satıyoruz! Gelin.", 'istanbul soguk demleme kahve'), "İSTANBUL'da soğuk-demleme, KAHVE satıyoruz!");
    assert.equal(around('Bugün ılık ışık var. Işıklı Çarşı’da açığız.', 'isikli carsi'), 'Işıklı Çarşı’da açığız.');
    assert.equal(around('We sell it. Try the café–crème: cold brew! Done', 'Cafe Creme'), 'Try the café–crème: cold brew!');
    assert.equal(around('Cafe\u0301 latte is here. Bye.', 'café latte'), 'Cafe\u0301 latte is here.', 'a combining accent stays in its word');
    assert.equal(around('The cold, (brew) "coffee" arrives.', 'cold brew coffee'), 'The cold, (brew) "coffee" arrives.');
    assert.deepEqual(findPhrase('Coffee brew cold.', significantWords('cold brew coffee')), null, 'another order is no mention');
  });

  it('takes the sentence at the start and at the end of the text, without a final stop', () => {
    assert.equal(around('Cold brew coffee is here. And more.', 'cold brew coffee'), 'Cold brew coffee is here.');
    assert.equal(around('First things. We love cold brew coffee', 'cold brew coffee'), 'We love cold brew coffee');
    assert.equal(around('cold brew coffee', 'cold brew coffee'), 'cold brew coffee');
  });

  it('cuts a very long sentence between words, around the mention, with "…" where it was cut', () => {
    const before = 'lorem ipsum dolor sit amet '.repeat(20);
    const after = ' consectetur adipiscing elit sed do'.repeat(20);
    const shown = /** @type {string} */ (around(`Start. ${before}and then cold, brew; coffee arrives${after} end. Next.`, 'cold brew coffee'));
    assert.ok(shown.startsWith('… ') && shown.endsWith(' …'), shown);
    assert.ok(shown.includes('and then cold, brew; coffee arrives'));
    assert.ok(shown.length <= SENTENCE_CHARS + 4, String(shown.length));
    const inner = shown.slice(2, -2);
    assert.ok(`Start. ${before}and then cold, brew; coffee arrives${after} end.`.includes(inner));
    for (const word of inner.split(' ')) assert.ok(['lorem', 'ipsum', 'dolor', 'sit', 'amet', 'and', 'then', 'cold,', 'brew;', 'coffee', 'arrives', 'consectetur', 'adipiscing', 'elit', 'sed', 'do'].includes(word), `whole words only: ${word}`);
    const atStart = /** @type {string} */ (around(`cold brew coffee${after}.`, 'cold brew coffee'));
    assert.ok(atStart.startsWith('cold brew coffee consectetur') && atStart.endsWith(' …') && atStart.length <= SENTENCE_CHARS + 2, atStart);
    const atEnd = /** @type {string} */ (around(`${before}cold brew coffee`, 'cold brew coffee'));
    assert.ok(atEnd.startsWith('… ') && atEnd.endsWith('amet cold brew coffee') && atEnd.length <= SENTENCE_CHARS + 2, atEnd);
    assert.equal(around(`${'x'.repeat(300)} cold brew coffee ${'y'.repeat(300)}`, 'cold brew coffee'), '… cold brew coffee …', 'a word longer than the room is left out whole');
  });

  it('shows a mention whose words stand far apart as its start and its end, never cutting the last word', () => {
    const gap = ' and a of to in on '.repeat(30);
    const text = `Intro here. Cold${gap}brew${gap}coffeemachinery is great. Bye.`;
    const range = /** @type {NonNullable<ReturnType<typeof findPhrase>>} */ (findPhrase(text, significantWords('cold brew coffeemachinery')));
    assert.ok(range.end - range.start > LONG_MENTION);
    const shown = sentenceAround(text, range);
    assert.ok(shown.startsWith('Cold and a of') && shown.includes(' … '), shown);
    assert.ok(shown.endsWith('coffeemachinery …'), shown);
    assert.ok(shown.length <= 300);
  });

  it('never cuts a character outside the Basic Multilingual Plane in two', () => {
    const shown = /** @type {string} */ (around(`${'😀'.repeat(200)} cold brew coffee ${'😀'.repeat(200)}`, 'cold brew coffee'));
    assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(shown), shown);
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
      observed: `“Cold Brew”: this page 300 impressions (position 6.0); also ${SITE}/coffee/cold-brew 120 impressions (position 4.5), ${SITE}/not-crawled 15 impressions (position 20.0)`,
      expected: 'When the pages are about the same thing, one page that is clearly the one for this search',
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
    const pages = [page('/cold-brew', { titles: ['Cold brew'] }), page('/blog', { text_excerpt: 'See tick: script, alert 1, script, javascript, alert 1.' })];
    const pageQueries = ['/cold-brew', '/blog'].map((path) => ({ url: `${SITE}${path}`, queries: [{ query, clicks: 1, impressions: 20, position: 3 }] }));
    const ctx = buildContext(makeCrawl({ pages }), { pageTargets: [{ url: `${SITE}/cold-brew`, query }], targetQueries: [query], pageQueries, keywordResearch: [{ keyword: query, impressions: 10, trend: [] }] });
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

describe('the evidence of the keyword findings in the Markdown report (review of 2026-12-13)', () => {
  it('never turns a search or an address from an import into a link: they stay in code spans', () => {
    const query = 'login www.evil-example.com reset';
    const url = 'https://evil-example.com/phish';
    const pages = [page('/cold-brew', { titles: ['Cold brew'] })];
    const pageQueries = [
      { url: `${SITE}/cold-brew`, queries: [{ query, clicks: 1, impressions: 20, position: 3 }] },
      { url, queries: [{ query, clicks: 1, impressions: 20, position: 3 }] },
    ];
    const ctx = buildContext(makeCrawl({ pages }), {
      targetQueries: [query], pageQueries, searchQueries: [{ query: `see ${url} now`, clicks: 0, impressions: 500, position: 2 }],
    });
    const { findings } = runChecks(checks.filter((check) => ['seo.keywords.search_without_page', 'seo.keywords.shared_query'].includes(check.id)), ctx, { detectedAt: '2026-12-13T00:00:00.000Z' });
    assert.deepEqual(findings.map((finding) => finding.check_id).sort(), ['seo.keywords.search_without_page', 'seo.keywords.shared_query']);
    for (const finding of findings) assert.ok(!JSON.stringify(finding.evidence.detail ?? '').includes('evil-example'), 'no search or address in a detail sentence');
    const md = renderMarkdown(makeRun({ findings }), {});
    assert.ok(md.includes('evil-example'), 'the search and the address are shown');
    const outsideCode = md.replace(/(`+)[\s\S]*?\1/g, '');
    assert.ok(!outsideCode.includes('evil-example'), 'no search or address outside a code span');
  });
});
