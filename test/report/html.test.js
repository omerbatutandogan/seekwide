import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderHtml } from '../../plugin/server/src/report/html.js';
import { compareRuns } from '../../plugin/server/src/store/compare.js';
import { SITE, makeField, makeLab, makeVitals } from '../helpers/factories.js';
import { makeCheckStat, makeFinding, makeRun } from '../helpers/run-factory.js';
import { PAYLOADS, assertSafeHtml, hostileInput, parseHtml } from './safety.js';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

/** @param {string} out @returns {string[]} */
const sectionIds = (out) => [...out.matchAll(/<section id="([^"]+)">/g)].map((m) => m[1]);

/** @param {string} out @param {string} id @returns {string} */
function section(out, id) {
  const start = out.indexOf(`<section id="${id}">`);
  assert.notEqual(start, -1, `no section ${id}`);
  return out.slice(start, out.indexOf('</section>', start));
}

/** @param {string} fragment @returns {string} Visible text: tags become spaces, entities are decoded. */
const textOf = (fragment) =>
  fragment
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');

const full = () => {
  const base = makeRun({ run_id: 'base-run', findings: makeRun().findings.slice(2) });
  const run = makeRun();
  return { run, options: { executiveSummary: 'Two sentences.\n\nAnd more.', recommendations: [{ title: 'Rewrite titles', detail: 'Use the brand name.' }], brandName: 'Acme Agency', logoDataUri: PNG, comparison: compareRuns(base, run) } };
};

test('without options the report has the mandatory sections in order', () => {
  const out = renderHtml(makeRun());
  assert.deepEqual(sectionIds(out), ['summary', 'scores', 'top-fixes', 'findings', 'scope', 'layers', 'not-run', 'method']);
  assert.ok(out.startsWith('<!doctype html>\n<html lang="en">'));
  assert.ok(out.endsWith('</html>\n'));
  assertSafeHtml(out);
});

test('with every option the report has all eleven sections in the contract order', () => {
  const { run, options } = full();
  const out = renderHtml(run, options);
  assert.deepEqual(sectionIds(out), ['summary', 'scores', 'top-fixes', 'changes', 'findings', 'suggestions', 'scope', 'layers', 'not-run', 'method']);
  assertSafeHtml(out);
  const headings = [...out.matchAll(/<h2>([^<]+)<\/h2>/g)].map((m) => m[1]);
  assert.deepEqual(headings, [
    'At a glance', 'Scores', 'Top fixes', 'Changes since the previous run', 'All findings by module',
    'Suggestions (not scored)', 'Scope and limits', 'Status by layer', 'Checks that did not run', 'Method',
  ]);
});

test('it is one self-contained file: inline CSS, no scripts, no external requests, a restrictive CSP', () => {
  const { run, options } = full();
  for (const out of [renderHtml(run, options), renderHtml(makeRun())]) {
    assert.equal(out.match(/<style>/g)?.length, 1);
    assert.ok(!/<script|<link|<iframe|<object|<embed|<base|<form/i.test(out));
    assert.ok(!/@import|url\s*\(/i.test(out));
    assert.ok(!/<[^>]+\s(?:src|srcset|poster|data|action|formaction|background)\s*=\s*"(?!data:image\/)/i.test(out));
    assert.match(out, /<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">/);
    assert.match(out, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
    assert.match(out, /<meta name="referrer" content="no-referrer">/);
  }
});

test('print styles: page size, page breaks, repeating table headers and exact colors', () => {
  const css = parseHtml(renderHtml(makeRun())).css;
  assert.match(css, /@page\{size:A4/);
  assert.match(css, /@media print\{/);
  assert.match(css, /break-inside:avoid/);
  assert.match(css, /thead\{display:table-header-group\}/);
  assert.match(css, /print-color-adjust:exact/);
  assert.match(css, /@media screen and \(max-width:640px\)/);
  assert.match(css, /@media screen and \(prefers-color-scheme:dark\)/, 'the dark theme is for the screen only; paper is always light');
  assert.ok(!css.includes('>'), 'the stylesheet has no ">"');
  assert.ok(css.length < 18000, `stylesheet is ${css.length} characters; keep it compact`);
});

test('title block: h1, the site as a link, the date from created_at, and "Prepared by" only with a brand name', () => {
  const plain = renderHtml(makeRun({ created_at: '2024-03-05T10:00:00Z' }));
  assert.match(plain, /<h1>SEO and link audit<\/h1>/);
  assert.match(plain, /<p class="site">Site <a class="u" href="https:\/\/example\.test\/" rel="noopener noreferrer nofollow">https:\/\/example\.test\/<\/a><\/p>/);
  assert.match(plain, /<p class="stamp"><b>5 March 2024<\/b>25 pages crawled<\/p>/);
  assert.match(plain, /<title>SEO and link audit: example\.test<\/title>/);
  assert.ok(!plain.includes('Prepared by') && !plain.includes('<img') && !plain.includes('class="brand"'));
  const branded = renderHtml(makeRun(), { brandName: 'Acme Agency' });
  assert.match(branded, /<div class="brand"><span>Prepared by Acme Agency<\/span><\/div>/);
  assert.ok(!branded.includes('<img'));
  assert.match(renderHtml(makeRun({ crawl: { pages_crawled: 1 } })), /<\/b>1 page crawled<\/p>/);
});

test('logo: embedded as a data URI image next to the brand name', () => {
  const out = renderHtml(makeRun(), { brandName: 'Acme Agency', logoDataUri: PNG });
  assert.match(out, /<div class="brand"><img src="data:image\/png;base64,[^"]+" alt="Acme Agency"><span>Prepared by Acme Agency<\/span><\/div>/);
  assert.match(renderHtml(makeRun(), { logoDataUri: PNG }), /<img src="data:image\/png;base64,[^"]+" alt="">/);
  assertSafeHtml(out);
});

test('a logo that is not a base64 PNG, JPEG, WebP or SVG data URI is refused', () => {
  for (const bad of ['https://evil.test/logo.png', '//evil.test/logo.png', 'javascript:alert(1)', 'data:text/html;base64,PHNjcmlwdD4=', 'data:image/gif;base64,R0lGOD', 'data:image/png,not-base64']) {
    assert.throws(() => renderHtml(makeRun(), { logoDataUri: bad }), TypeError, bad);
  }
});

test('summary: factual by default, the written summary labelled as interpretation when given', () => {
  const factual = textOf(section(renderHtml(makeRun()), 'summary'));
  assert.match(factual, /Seekwide crawled 25 pages of example\.test/);
  assert.ok(!factual.includes('Written summary'));
  assert.match(factual, /Measured in this run/);

  const out = section(renderHtml(makeRun(), { executiveSummary: 'First point.\n\nSecond point.' }), 'summary');
  assert.match(out, /<p class="tag">Written summary \(interpretation, not scored\)/);
  assert.match(out, /<p>First point\.<\/p>\s*<p>Second point\.<\/p>/);
  assert.ok(!out.includes('Seekwide crawled'));
  assert.match(out, /<div class="kpis"><p class="cap">Measured in this run<\/p>(?:<div class="panel kpi(?: hl)?"><b>[^<]+(?:<small>[^<]+<\/small>)?<\/b><span>[^<]+<\/span><\/div>){4}<\/div>/);
  assert.match(out, /<div class="panel kpi hl"><b>6<\/b><span>Critical or high<\/span><\/div><div class="panel kpi"><b>3 <small>of 5<\/small><\/b><span>Checks run<\/span><\/div>/);
});

test('scope: budget, truncation, blocks, robots.txt, sitemap and user agent', () => {
  const ok = textOf(section(renderHtml(makeRun()), 'scope'));
  assert.match(ok, /Pages crawled 25 of 25 pages allowed \(23 HTML, 21 indexable\)/);
  assert.match(ok, /Page limit reached No\./);
  assert.match(ok, /Blocked No\./);
  assert.match(ok, /robots\.txt Found and read\./);
  assert.match(ok, /Sitemap 24 URLs listed in XML sitemaps\./);
  assert.match(ok, /User agent seekwide\/0\.1\.0-alpha\.1/);
  assert.match(section(renderHtml(makeRun()), 'scope'), /<dt>User agent<\/dt><dd><code>seekwide/);

  const limited = textOf(section(renderHtml(makeRun({ crawl: { truncated: true, robots_status: 'unreachable', sitemap_urls: 0, blocked: { reason: 'rate_limited', url: 'https://example.test/x', status: 429 } } })), 'scope'));
  assert.match(limited, /Page limit reached Yes\./);
  assert.match(limited, /Blocked The crawl stopped early at https:\/\/example\.test\/x \(HTTP 429\): the site kept answering "too many requests"\./);
  assert.match(limited, /treated every URL as disallowed/);
  assert.match(limited, /No URLs found in XML sitemaps\./);
});

test('layers: technical eligibility is measured; one says "No data in this version" with a planned source; search visibility, AI visibility and experience say why they have no data in this run', () => {
  const out = section(renderHtml(makeRun()), 'layers');
  const cards = out.split(/<div class="panel layer(?: on)?">/).slice(1);
  assert.equal(cards.length, 5);
  assert.match(out, /<div class="panel layer on">\s*<h3>Technical eligibility/);
  assert.match(cards[0], /^\s*<h3>Technical eligibility \(this run\)<\/h3><span class="pill">Measured in this run<\/span>/);
  assert.match(cards[4], /<span class="pill">No data in this version<\/span>/);
  assert.match(cards[4], /Planned source: /);
  assert.match(cards[1], /<span class="pill">No data in this run<\/span>/);
  assert.match(cards[1], /None was imported for this report\./);
  assert.match(cards[2], /<span class="pill">No data in this run<\/span>/);
  assert.match(cards[2], /AI Performance report/);
  assert.match(cards[2], /None was imported for this report\./);
  assert.doesNotMatch(cards[2], /No data in this version|Planned source/);
  assert.match(cards[3], /<span class="pill">No data in this run<\/span>/);
  assert.match(cards[3], /<p class="src">Source: the Chrome UX Report\. It was not asked in this run\.<\/p>/);
  assert.deepEqual(cards.slice(1).map((c) => /<h3>([^<]+)<\/h3>/.exec(c)?.[1]), ['Search visibility', 'AI visibility', 'Experience', 'Business results']);
});

/** @param {string} out @returns {string[]} The score tiles, in order. */
const tiles = (out) => section(out, 'scores').split(/<div class="panel tile(?: ns)?">/).slice(1);

test('scores: a note is not shown next to a score that exists', () => {
  const run = makeRun();
  run.modules.seo = { ...run.modules.seo, note: 'should not appear' };
  assert.ok(!renderHtml(run).includes('should not appear'));
});

test('scope: pages the crawler could not read are counted, with the reason, only when there are some', () => {
  const scope = (crawl) => textOf(section(renderHtml(makeRun({ crawl })), 'scope'));
  assert.ok(!scope({}).includes('Pages not read'));
  assert.ok(!scope({ unreadable_pages: 0 }).includes('Pages not read'));
  const none = makeRun();
  delete none.crawl.unreadable_pages;
  assert.ok(!textOf(section(renderHtml(none), 'scope')).includes('Pages not read'));

  assert.match(scope({ unreadable_pages: 1 }), /Pages not read 1 page could not be read\. The crawler was refused there \(a firewall or bot challenge, a rate limit, or a robots\.txt rule reached through a redirect\), so it was left out of the checks and this audit is incomplete\./);
  assert.match(scope({ unreadable_pages: 12 }), /Pages not read 12 pages could not be read\..* so they were left out of the checks and this audit is incomplete\./);
  assert.match(section(renderHtml(makeRun({ crawl: { unreadable_pages: 2 } })), 'scope'), /<dt>Blocked<\/dt><dd>No\.<\/dd><dt>Pages not read<\/dt><dd>2 pages could not be read/);
});

test('summary: the factual summary says the audit is incomplete when pages could not be read', () => {
  assert.ok(!textOf(section(renderHtml(makeRun()), 'summary')).includes('could not be read'));
  assert.match(textOf(section(renderHtml(makeRun({ crawl: { unreadable_pages: 3 } })), 'summary')), /3 pages could not be read\..* this audit is incomplete\./);
});

test('a score that is not a number cannot reach the style attribute', () => {
  const run = makeRun();
  run.modules.seo.score = /** @type {any} */ ('50%;background:url(//evil.test/x)');
  run.modules.seo.coverage = /** @type {any} */ ('1;background:url(//evil.test/y)');
  run.modules.links.score = 9999;
  run.modules.links.coverage = 7;
  const out = renderHtml(run);
  assertSafeHtml(out);
  assert.ok(!out.includes('evil.test'));
  assert.match(out, /style="width:100%"/);
  assert.match(out, /stroke-dasharray="100 100"/);
});

test('top fixes lists at most ten groups while all findings lists every group', () => {
  const findings = Array.from({ length: 12 }, (_, i) => makeFinding({ check_id: `seo.c${String(i).padStart(2, '0')}`, title: `Problem ${i}`, severity: 'medium', url: `https://example.test/${i}` }));
  const out = renderHtml(makeRun({ findings }));
  const top = section(out, 'top-fixes');
  assert.equal((top.match(/<article class="panel fix/g)?.length ?? 0) + (top.match(/<li>/g)?.length ?? 0), 10);
  assert.equal(section(out, 'findings').match(/<details class="f"/g)?.length, 12);
});

test('"no findings" is stated, not hidden', () => {
  const out = renderHtml(makeRun({ findings: [] }));
  assert.match(section(out, 'top-fixes'), /No findings\. Every check that ran passed\./);
  assert.match(section(out, 'findings'), /<p class="panel pad">No findings\.<\/p>/);
  assert.ok(!out.includes('Findings by module'));
  for (const tile of tiles(out)) assert.match(tile, /<span class="none">No findings<\/span>/);
  assertSafeHtml(out);
});

test('all findings: up to maxUrlsPerCheck items and "+N more"', () => {
  const findings = Array.from({ length: 25 }, (_, i) => makeFinding({ url: `https://example.test/p${String(i).padStart(2, '0')}` }));
  const items = (out) => section(out, 'findings').match(/<tr><td>/g)?.length;
  const run = makeRun({ findings });
  assert.equal(items(renderHtml(run)), 10);
  assert.match(renderHtml(run), /<p class="mf">\+15 more findings not shown\.<\/p>/);
  assert.equal(items(renderHtml(run, { maxUrlsPerCheck: 3 })), 3);
  assert.match(renderHtml(run, { maxUrlsPerCheck: 3 }), /\+22 more findings not shown\./);
  assert.equal(items(renderHtml(run, { maxUrlsPerCheck: 25 })), 25);
  assert.ok(!renderHtml(run, { maxUrlsPerCheck: 25 }).includes('more finding'));
  assert.match(renderHtml(makeRun({ findings: findings.slice(0, 2) }), { maxUrlsPerCheck: 1 }), /\+1 more finding not shown\./);
});

test('suggestions are labelled as not scored, and only appear when given', () => {
  assert.ok(!renderHtml(makeRun()).includes('Suggestions'));
  assert.ok(!renderHtml(makeRun(), { recommendations: [] }).includes('Suggestions'));
  const out = section(renderHtml(makeRun(), { recommendations: [{ title: 'Rewrite titles', detail: 'Use the brand name.' }, { title: 'Add a sitemap', detail: 'List it in robots.txt.' }] }), 'suggestions');
  assert.match(out, /<h2>Suggestions \(not scored\)<\/h2><div class="panel pad"><p class="tag">Written from the findings by the model that ran the audit\./);
  assert.match(out, /<ol class="recs"><li><h3>Rewrite titles<\/h3><p>Use the brand name\.<\/p><\/li><li><h3>Add a sitemap<\/h3>/);
});

test('checks that did not run are listed with reasons, or all checks ran is stated', () => {
  const out = section(renderHtml(makeRun()), 'not-run');
  assert.match(out, /<td><code>links\.orphan\.sitemap_only<\/code><\/td><td>Skipped<\/td><td>Needs a complete crawl\./);
  assert.match(section(renderHtml(makeRun({ checks: [makeCheckStat({ id: 'seo.x', status: 'error', skip_reason: 'Check failed to run: boom' })] })), 'not-run'), /<td>Error<\/td><td>Check failed to run: boom<\/td>/);
  assert.match(section(renderHtml(makeRun({ checks: [makeCheckStat()] })), 'not-run'), /<p>All checks ran\.<\/p>/);
});

test('changes since the previous run: counts, score deltas, lists and caveats', () => {
  const run = makeRun({ run_id: 'now' });
  const base = makeRun({ run_id: 'before', findings: run.findings.slice(3), rules_version: '0.0.9', crawl: { truncated: true } });
  base.modules.seo.score = 70;
  const out = section(renderHtml(run, { comparison: compareRuns(base, run) }), 'changes');
  assert.match(out, /Compared with run <code>before<\/code>\./);
  assert.match(out, /<div class="fig"><b>0<\/b><span>Resolved<\/span><\/div><div class="fig"><b>3<\/b><span>New<\/span><\/div><div class="fig"><b>7<\/b><span>Still present<\/span><\/div>/);
  assert.match(out, /<td>SEO<\/td><td class="n">70<\/td><td class="n">78<\/td><td class="n">\+8<\/td>/);
  assert.match(out, /<h3>New \(3 findings\)<\/h3><ul><li>robots\.txt blocks the whole site \(<code>seo\.robots\.disallow_all<\/code>\): 1<\/li>/);
  assert.match(out, /<div class="warn"><strong>Caveats<\/strong><ul><li>The rules version changed from 0\.0\.9/);
  assert.ok(!out.includes('<h3>Resolved'), 'an empty list is not shown');

  const clean = makeRun({ run_id: 'now', findings: [] });
  const quiet = section(renderHtml(clean, { comparison: compareRuns(makeRun({ run_id: 'before' }), clean) }), 'changes');
  assert.match(quiet, /<h3>Resolved \(10 findings\)<\/h3>/);
  assert.ok(!quiet.includes('Caveats'));
});

test('method: crawl behaviour, confirmed and likely, versions and the no-prediction statement', () => {
  const out = section(renderHtml(makeRun({ plugin_version: '9.9.9', rules_version: '8.8.8' })), 'method');
  assert.match(out, /<strong>How the crawl works\.<\/strong> Seekwide fetches pages one at a time/);
  assert.match(out, /Confirmed means the problem is a measured fact\. Likely means a strong signal/);
  assert.match(out, /Seekwide 9\.9\.9, rules 8\.8\.8/);
  assert.match(out, /does not predict rankings or traffic/);
});

test('footer names the versions, the run and the date', () => {
  assert.match(renderHtml(makeRun({ created_at: '2024-03-05T10:00:00Z', plugin_version: '1.2.3', rules_version: '4.5.6', run_id: 'r-9' })), /<footer>Seekwide 1\.2\.3 &middot; rules 4\.5\.6 &middot; run <code>r-9<\/code> &middot; 2024-03-05<\/footer>/);
});

test('the report says which layers have no data and what the audit does not do', () => {
  const out = renderHtml(makeRun());
  assert.equal(out.match(/No data in this version/g)?.length, 1, 'the one layer this version cannot measure');
  assert.equal(out.match(/No data in this run/g)?.length, 3, 'search visibility, AI visibility and experience, which this run did not fill');
  assert.match(out, /Not covered: whether the pages are actually indexed\./);
  assert.match(out, /The layers marked &quot;No data&quot; were not measured at all, and a layer marked &quot;Imported data&quot; holds figures the user supplied\./);
});

test('the same arguments give byte-identical output, whatever the clock says', (t) => {
  const { run, options } = full();
  const first = renderHtml(structuredClone(run), structuredClone(options));
  t.mock.timers.enable({ apis: ['Date'], now: new Date('1999-01-01T00:00:00Z') });
  const second = renderHtml(structuredClone(run), structuredClone(options));
  t.mock.timers.setTime(new Date('2040-06-06T06:06:06Z').getTime());
  const third = renderHtml(structuredClone(run), structuredClone(options));
  assert.equal(second, first);
  assert.equal(third, first);
  assert.ok(!/1999|2040/.test(first));
});

test('rendering does not change the run or the options', () => {
  const { run, options } = full();
  const copies = structuredClone({ run, options });
  renderHtml(run, options);
  assert.deepEqual({ run, options }, copies);
});

test('a hand-edited severity or confidence cannot add attributes or classes', () => {
  const finding = makeFinding({ severity: /** @type {any} */ ('high" onmouseover="alert(1)'), confidence: /** @type {any} */ ('x" onclick="y') });
  const out = renderHtml(makeRun({ findings: [finding] }));
  assertSafeHtml(out);
  assert.match(out, /<details class="f" id="c-seo\.title\.missing">\s*<summary><span class="chip s-info">/);
  assert.match(out, /<span class="conf likely">Likely<\/span>/);
});

for (const payload of PAYLOADS) {
  test(`hostile text in every field cannot inject HTML: ${JSON.stringify(payload).slice(0, 40)}`, () => {
    const { run, options } = hostileInput(payload);
    const out = renderHtml(run, { ...options, logoDataUri: PNG });
    assertSafeHtml(out);
    assert.ok(!/<script/i.test(out));
    assert.ok(!/\son(?:error|load|click|mouseover)\s*=/i.test(parseHtml(out).tags.map((tag) => Object.keys(tag.attrs).join(' ')).join(' ')));
  });
}

test('a single hostile field at a time: each dynamic field is rendered escaped', () => {
  const payload = '"><img src=x onerror=alert(1)>';
  const escaped = '&quot;&gt;&lt;img src=x onerror=alert(1)&gt;';
  const cases = {
    title: (run) => { run.findings[1].title = payload; },
    url: (run) => { run.findings[1].url = payload; },
    selector: (run) => { run.findings[1].selector = payload; },
    observed: (run) => { run.findings[1].evidence.observed = payload; },
    expected: (run) => { run.findings[1].evidence.expected = payload; },
    detail: (run) => { run.findings[1].evidence.detail = payload; },
    related: (run) => { run.findings[1].related_urls = [payload]; run.findings[1].check_id = 'seo.title.duplicate'; },
    recommendation: (run) => { run.findings[1].recommendation = payload; },
    docRef: (run) => { run.findings[1].doc_ref = payload; },
    checkId: (run) => { run.findings[1].check_id = payload; },
    skipReason: (run) => { run.checks[3].skip_reason = payload; },
    checkStatId: (run) => { run.checks[3].id = payload; },
    userAgent: (run) => { run.crawl.user_agent = payload; },
    robots: (run) => { run.crawl.robots_status = payload; },
    blocked: (run) => { run.crawl.blocked = { reason: payload, url: payload, status: 403 }; },
    startUrl: (run) => { run.start_url = payload; },
    siteOrigin: (run) => { run.site_origin = payload; run.start_url = payload; },
    pluginVersion: (run) => { run.plugin_version = payload; },
    rulesVersion: (run) => { run.rules_version = payload; },
    runId: (run) => { run.run_id = payload; },
    createdAt: (run) => { run.created_at = payload; },
    scoreNote: (run) => { run.modules.links.score = null; run.modules.links.note = payload; },
    moduleName: (run) => { run.modules[payload] = { score: 1, coverage: 1, checks_total: 1, checks_run: 1, checks_skipped: 0 }; },
    requested: (run) => { run.modules_requested = [payload]; },
  };
  for (const [name, mutate] of Object.entries(cases)) {
    const run = makeRun();
    mutate(run);
    const out = renderHtml(run);
    assertSafeHtml(out);
    assert.ok(out.includes(escaped.slice(0, 20)), `${name} was not rendered`);
  }
  for (const [name, options] of Object.entries({
    summary: { executiveSummary: payload },
    recommendationTitle: { recommendations: [{ title: payload, detail: 'd' }] },
    recommendationDetail: { recommendations: [{ title: 't', detail: payload }] },
    brand: { brandName: payload },
  })) {
    const out = renderHtml(makeRun(), options);
    assertSafeHtml(out);
    assert.ok(out.includes(escaped.slice(0, 20)), `${name} was not rendered`);
  }
});

test('a hostile comparison is escaped too', () => {
  const payload = '<script>alert(1)</script>';
  const run = makeRun({ run_id: 'now', start_url: `https://example.test/${payload}` });
  const base = makeRun({ run_id: payload, rules_version: payload, findings: [makeFinding({ check_id: payload, title: payload })] });
  const out = renderHtml(run, { comparison: compareRuns(base, run) });
  assertSafeHtml(out);
  assert.ok(out.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
});

/** A measurement with a slow site-wide LCP, a slow start page in the lab, and a blog post without field data. */
const measured = () =>
  makeVitals({
    origin: { origin: SITE, field: makeField({ lcp_ms: { p75: 3140, good: 0.61 }, cls: { p75: 0.31, good: 0.4 } }), field_note: null },
    pages: [
      { url: `${SITE}/`, why: 'Start page', lab: makeLab({ lcp_ms: 4312, cls: 0.104, tbt_ms: 650 }), lab_note: null, field: makeField(), field_note: null },
      { url: `${SITE}/blog/a`, why: 'One of 3 pages under /blog/', lab: makeLab(), lab_note: null, field: null, field_note: 'The Chrome UX Report has no phone data for this page.' },
    ],
  });

const NO_KEY = 'No Google API key is set, and the Chrome UX Report API requires one. Add a key in the plugin settings to collect field data.';

/** What an audit without a Google API key stores when PageSpeed Insights answers. */
const labOnly = () =>
  makeVitals({
    field: { available: false, reason: NO_KEY, form_factor: 'phone' },
    origin: { origin: SITE, field: null, field_note: null },
    pages: [{ url: `${SITE}/`, why: 'Start page', lab: makeLab({ lcp_ms: 2600 }), lab_note: null, field: null, field_note: null }],
    notes: [NO_KEY],
  });

const REFUSED = "PageSpeed Insights refused the request: Google's quota for requests without an API key is used up. Add a Google API key in the plugin settings.";

/** What an audit without a Google API key stores today: nothing measured, with the reasons. */
const refused = () =>
  makeVitals({
    lab: { available: false, reason: REFUSED, device: 'mobile' },
    field: { available: false, reason: NO_KEY, form_factor: 'phone' },
    origin: { origin: SITE, field: null, field_note: null },
    pages: [{ url: `${SITE}/`, why: 'Start page', lab: null, lab_note: REFUSED, field: null, field_note: null }],
    notes: [REFUSED, NO_KEY],
  });

test('Core Web Vitals section: after the status by layer, with sources, a table of rated values and the legend', () => {
  const out = renderHtml(makeRun({ core_web_vitals: measured() }));
  assert.deepEqual(sectionIds(out), ['summary', 'scores', 'top-fixes', 'findings', 'scope', 'layers', 'core-web-vitals', 'not-run', 'method']);
  assertSafeHtml(out);
  const part = section(out, 'core-web-vitals');
  assert.match(part, /<h2>Core Web Vitals<\/h2>/);
  assert.match(part, /<dt>Lab data<\/dt><dd>PageSpeed Insights tested 2 of 2 pages on an emulated phone\.<\/dd>/);
  assert.match(part, /<dt>Field data<\/dt><dd>The Chrome UX Report has data from real Chrome users on phones for the site as a whole and 1 tested page, collected 2026-10-12 to 2026-11-08\.<\/dd>/);
  assert.deepEqual([...part.matchAll(/<th scope="col" class="n">([^<]+)<\/th>/g)].map((m) => m[1]), ['LCP (field)', 'INP (field)', 'CLS (field)', 'LCP (lab)', 'CLS (lab)', 'TBT (lab)']);
  const rows = part.slice(0, part.indexOf('</tbody>')).split('<tr>').slice(2).map(textOf).map((row) => row.trim());
  assert.deepEqual(rows, [
    `Whole site ${SITE} 3.140 s Needs improvement 150 ms Good 0.31 Poor — — —`.replace(/—/g, '&mdash;'),
    `${SITE}/ Start page 2.100 s Good 150 ms Good 0.05 Good 4.312 s Poor 0.104 Needs improvement 650 ms Poor`,
    `${SITE}/blog/a One of 3 pages under /blog/ &mdash; &mdash; &mdash; 1.800 s Good 0.02 Good 120 ms Good`,
  ]);
  assert.match(part, /<td class="n">4\.312 s<br><span class="rt rt-poor">Poor<\/span><\/td>/);
  assert.match(part, /<td class="n">3\.140 s<br><span class="rt rt-mid">Needs improvement<\/span><\/td>/);
  assert.match(part, /<td class="n">150 ms<br><span class="rt rt-good">Good<\/span><\/td>/);
  assert.ok(part.includes(`<a class="u" href="${SITE}/blog/a" rel="noopener noreferrer nofollow">${SITE}/blog/a</a>`));
  assert.match(part, /<p class="meta-p">Field values are the 75th percentile/);
  assert.match(section(out, 'layers'), /<h3>Experience<\/h3><span class="pill">Measured in this run<\/span>/);
  assert.match(section(out, 'method'), /<strong>How Core Web Vitals are measured\.<\/strong>/);
});

test('Core Web Vitals section without a key: lab columns only, with the reason for the missing field data', () => {
  const out = renderHtml(makeRun({ core_web_vitals: labOnly() }));
  const part = section(out, 'core-web-vitals');
  assert.deepEqual([...part.matchAll(/<th scope="col" class="n">([^<]+)<\/th>/g)].map((m) => m[1]), ['LCP (lab)', 'CLS (lab)', 'TBT (lab)']);
  assert.ok(textOf(part).includes(`Field data ${NO_KEY}`));
  assert.ok(!part.includes('<ul class="meta-p">'), 'the reason is on the status line, so it is not listed again');
  const noted = section(renderHtml(makeRun({ core_web_vitals: { ...labOnly(), notes: ['PageSpeed Insights tested 1 of 2 pages.'] } })), 'core-web-vitals');
  assert.match(noted, /<ul class="meta-p"><li>PageSpeed Insights tested 1 of 2 pages\.<\/li><\/ul>/);
  assertSafeHtml(out);
});

test('Core Web Vitals section when Google refused: the reasons and no table', () => {
  const out = renderHtml(makeRun({ core_web_vitals: refused() }));
  const part = section(out, 'core-web-vitals');
  assert.ok(!part.includes('<table'));
  assert.ok(textOf(part).includes(`Lab data ${REFUSED}`));
  assert.match(section(out, 'layers'), /<h3>Experience<\/h3><span class="pill">No data in this run<\/span>/);
  assertSafeHtml(out);
});

test('a run without a measurement has no Core Web Vitals section', () => {
  assert.ok(!sectionIds(renderHtml(makeRun())).includes('core-web-vitals'));
  assert.ok(!sectionIds(renderHtml(makeRun({ core_web_vitals: null }))).includes('core-web-vitals'));
});

test('scores: a tile per module with a ring of the score, coverage next to it, checks run and severity counts', () => {
  const out = section(renderHtml(makeRun()), 'scores');
  const [seo, links] = tiles(renderHtml(makeRun()));
  assert.match(seo, /<svg class="ring" viewBox="0 0 64 64" aria-hidden="true"><circle class="bg" cx="32" cy="32" r="26"\/><circle class="fg" cx="32" cy="32" r="26" pathLength="100" stroke-dasharray="78 100"\/><text x="32" y="39">78<\/text><\/svg>/);
  assert.match(seo, /<h3><a href="#m-seo">SEO<\/a><\/h3><div class="kind">78 \/ 100<\/div>/);
  assert.match(seo, /<span class="bar"><i style="width:94%"><\/i><\/span>Coverage <b>94%<\/b> &middot; 32 of 34 checks \(2 skipped\)/);
  assert.deepEqual([...seo.matchAll(/<\/svg>(\d+ \w+)<\/span>/g)].map((m) => m[1]), ['1 critical', '3 high', '1 medium', '2 low', '1 info']);
  assert.match(links, /<div class="kind">88 \/ 100<\/div>/);
  assert.deepEqual([...links.matchAll(/<\/svg>(\d+ \w+)<\/span>/g)].map((m) => m[1]), ['2 high']);
  assert.ok(out.indexOf('>SEO<') < out.indexOf('>Links<'));
  assert.match(out, /<p class="small">A score is the weighted pass rate/);
  assert.ok(!/fill|stroke:#|green|red/i.test(seo.replace(/class="[^"]*"/g, '')), 'a ring is never coloured by its value');
  assert.match(section(renderHtml(makeRun({ modules: {} })), 'scores'), /No module was scored\./);
});

test('scores: a null score shows a dashed "No score" tile with its reason', () => {
  const run = makeRun();
  run.modules.links = { ...run.modules.links, score: null, note: 'The crawl was blocked before any page could be read, so there is nothing to score.' };
  const out = renderHtml(run);
  const [seo, links] = tiles(out);
  assert.match(section(out, 'scores'), /<div class="panel tile ns">/);
  assert.match(links, /<text x="32" y="36">No score<\/text>/);
  assert.ok(!links.includes('class="fg"'), 'no arc without a score');
  assert.match(links, /<div class="kind">No score<\/div>/);
  assert.match(links, /<p class="reason">The crawl was blocked before any page could be read, so there is nothing to score\.<\/p>/);
  assert.match(links, /Coverage <b>80%<\/b>/);
  assert.match(seo, /<div class="kind">78 \/ 100<\/div>/);
  assert.ok(!out.includes('n/a'));
  assertSafeHtml(out);
});

test('scores: a null score without a note, as in older runs, shows "No score" without a reason', () => {
  const run = makeRun();
  run.modules.links = { score: null, coverage: 0.8, checks_total: 10, checks_run: 8, checks_skipped: 2 };
  const [, links] = tiles(renderHtml(run));
  assert.match(links, /<div class="kind">No score<\/div>/);
  assert.ok(!links.includes('class="reason"'));
  assertSafeHtml(renderHtml(run));
});

test('scores: a module none of whose checks ran is "Not run"; a count is shown as a count, not a score', () => {
  const run = makeRun({ modules_requested: ['seo', 'links', 'security', 'ai'] });
  run.modules.security_headers = { score: null, count: null, coverage: 0, checks_total: 5, checks_run: 0, checks_skipped: 5, note: 'None of the checks behind this score could run.' };
  run.modules.ai = { score: null, count: { passed: 3, of: 5 }, coverage: 0.95, checks_total: 22, checks_run: 21, checks_skipped: 1, note: '3 of 5 AI readiness checks passed. A count, not a score.' };
  const out = renderHtml(run);
  const byName = Object.fromEntries(tiles(out).map((t) => [/<h3>(?:<a [^>]+>)?([^<]+)/.exec(t)?.[1], t]));
  const headers = byName['Security headers'];
  assert.match(headers, /<text x="32" y="36">Not run<\/text>/);
  assert.match(headers, /<div class="kind">A count, not a score<\/div>/);
  assert.match(headers, /<p class="reason">None of the checks behind this score could run\.<\/p>/);
  assert.match(headers, /Coverage <b>0%<\/b> &middot; 0 of 5 checks \(5 skipped\)/);
  const ai = byName['AI readiness'];
  assert.match(ai, /<div class="pips" aria-hidden="true"><i><\/i><i><\/i><i><\/i><i class="off"><\/i><i class="off"><\/i><\/div>/);
  assert.match(ai, /<div class="kind">A count, not a score<\/div>/);
  assert.match(ai, /<p class="reason">3 of 5 AI readiness checks passed/);
  assert.ok(!ai.includes('/ 100') && !ai.includes('stroke-dasharray'));
  assertSafeHtml(out);
});

test('top fixes: the first three as large cards, the rest as a short list, each linked to its evidence', () => {
  const out = section(renderHtml(makeRun()), 'top-fixes');
  const cards = out.split('<article class="panel fix').slice(1);
  assert.equal(cards.length, 3);
  assert.match(cards[0], /^ t-critical">\s*<div class="badges"><span class="rk">01<\/span><span class="chip s-critical"><svg class="ic" aria-hidden="true"><use href="#i-critical"\/><\/svg>Critical<\/span><span class="conf confirmed">Confirmed<\/span><\/div>\s*<h3><a href="#c-seo\.robots\.disallow_all">robots\.txt blocks the whole site<\/a><\/h3>/);
  assert.match(cards[1], /<span class="chip s-high">.*High<\/span>/);
  assert.match(cards[1], /<p><strong>What to do:<\/strong> Add a unique, descriptive title element/);
  assert.match(cards[1], /<div class="where"><p>3 findings<\/p>/);
  assert.equal(cards[1].match(/<a class="u" href="https:\/\/example\.test\/(?:about|contact|pricing)"/g)?.length, 3);
  assert.match(cards[1], /<code>seo\.title\.missing<\/code> &middot; <a class="doc" href="https:\/\/developers\.google\.com\/search\/docs\/appearance\/title-link" rel="noopener noreferrer nofollow">Documentation<\/a>/);
  const rest = out.slice(out.indexOf('<ol class="panel more" start="4">'));
  const items = rest.split('<li>').slice(1);
  assert.equal(items.length, 4);
  assert.match(items[0], /^<span class="rk">04<\/span><span><a href="#c-seo\.title\.duplicate">Duplicate title<\/a><span class="do"><strong>What to do:<\/strong> Give each page a title of its own\.<\/span><span class="fn">1 finding<\/span><\/span>/);
  assert.match(items[3], /<span class="chip s-info">.*Info<\/span><span class="conf likely">Likely<\/span>/);
  assert.match(out, /Confirmed means a measured fact\. Likely means/);
  const full = renderHtml(makeRun());
  for (const id of [...out.matchAll(/href="#(c-[^"]+)"/g)].map((m) => m[1])) assert.ok(full.includes(`<details class="f" id="${id}"`), id);
});

test('all findings: one finding shows its page, source, detail, observed and expected side by side, selector and line', () => {
  const out = section(renderHtml(makeRun()), 'findings');
  const row = out.slice(out.indexOf('id="c-seo.robots.disallow_all"'));
  assert.match(row, /<div class="hit"><div class="hit-h"><a class="u" href="https:\/\/example\.test\/robots\.txt"/);
  assert.match(row, /<div class="oe"><div><span class="k">Observed<\/span><code>User-agent: \* Disallow: \/<\/code><\/div><\/div>|<span class="k">Observed<\/span><code>User-agent: \*\nDisallow: \/<\/code>/);
  const sitemap = out.slice(out.indexOf('id="c-seo.sitemap.missing"'));
  assert.match(sitemap, /<div class="hit-h"><span class="u">Whole site<\/span><\/div>\s*<p class="found">No sitemap was listed/);
  const seoDup = out.slice(out.indexOf('id="c-seo.title.duplicate"'));
  assert.match(seoDup, /<span class="k">Selector<\/span><code>head &gt; title<\/code>/);
  assert.match(seoDup, /<span class="k">Also<\/span><a class="u" href="https:\/\/example\.test\/services\/b"/);
  const broken = renderHtml(makeRun({ findings: makeRun().findings.slice(4, 5) }));
  assert.match(broken, /<span class="k">Observed<\/span><code>\{&quot;target&quot;:&quot;https:\/\/example\.test\/old-post&quot;,&quot;status&quot;:404\}<\/code><\/div><div><span class="k">Expected<\/span><code>A link to a page that answers 200<\/code>/);
  assert.match(broken, /<span><span class="k">Selector<\/span><code>a\[href=&quot;\/old-post&quot;\]<\/code><\/span><span><span class="k">Line<\/span>42<\/span>/);
});

test('all findings: a finding card shows "What to do" first, then the evidence, with the check id and documentation last', () => {
  const out = section(renderHtml(makeRun()), 'findings');
  const row = out.slice(out.indexOf('id="c-seo.meta_description.missing"'), out.indexOf('</details>', out.indexOf('id="c-seo.meta_description.missing"')));
  const what = row.indexOf('<div class="dobox"><p><span class="k">What to do</span>Write a meta description that summarizes the page.</p></div>');
  assert.ok(what > 0, 'the recommendation is on the card');
  assert.ok(what < row.indexOf('<div class="hit">'));
  assert.ok(row.indexOf('<div class="hit">') < row.indexOf('<p class="meta"><code>seo.meta_description.missing</code><span>1 finding</span><span><a class="doc" href="https://developers.google.com/search/docs/appearance/snippet"'));
  for (const g of makeRun().findings) assert.ok(out.includes(`<span class="k">What to do</span>${g.recommendation.replace(/'/g, '&#39;')}`), g.check_id);
  const none = renderHtml(makeRun({ findings: [makeFinding({ recommendation: '' })] }));
  assert.ok(!none.includes('class="dobox"'), 'no empty box without a recommendation');
});

test('all findings: grouped by module, most urgent module first, then by severity band with counts of checks and findings', () => {
  const out = section(renderHtml(makeRun()), 'findings');
  assert.match(out, /<p class="lede">10 findings in 7 checks\./);
  const modules = [...out.matchAll(/<div class="panel mod" id="(m-[^"]+)"><div class="mod-h"><h3>([^<]+)<\/h3>/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(modules, [['m-seo', 'SEO'], ['m-links', 'Links']]);
  const seo = out.slice(out.indexOf('id="m-seo"'), out.indexOf('id="m-links"'));
  assert.match(seo, /<div class="mod-h"><h3>SEO<\/h3><span class="sc">78<small> \/ 100<\/small><\/span><span class="cv">Coverage 94% &middot; 32 of 34 checks<\/span>/);
  const bands = [...seo.matchAll(/<h4 class="band b-(\w+)">.*?<\/svg>(\w+) <span class="x">&middot; ([^<]+)<\/span><\/h4>/g)].map((m) => [m[1], m[2], m[3]]);
  assert.deepEqual(bands, [
    ['critical', 'Critical', '1 check, 1 finding'],
    ['high', 'High', '1 check, 3 findings'],
    ['medium', 'Medium', '1 check, 1 finding'],
    ['low', 'Low', '2 checks, 2 findings'],
    ['info', 'Info', '1 check, 1 finding · informational checks do not change a score'],
  ]);
  const rows = [...seo.matchAll(/<summary><span class="chip s-(\w+)">.*?<\/svg>\w+<\/span><span class="ft">([^<]+)<\/span><span class="conf (\w+)">[^<]+<\/span><span class="fn">([^<]+)<\/span>/g)].map((m) => [m[1], m[2], m[3], m[4]]);
  assert.deepEqual(rows, [
    ['critical', 'robots.txt blocks the whole site', 'confirmed', '1 page'],
    ['high', 'Title missing', 'confirmed', '3 pages'],
    ['medium', 'Duplicate title', 'confirmed', '1 page'],
    ['low', 'Meta description missing', 'confirmed', '1 page'],
    ['low', 'No XML sitemap found', 'confirmed', 'Whole site'],
    ['info', 'Title may be cut off in results', 'likely', '1 page'],
  ]);
  const nav = renderHtml(makeRun()).match(/<nav class="idx" aria-label="Contents">[\s\S]*?<\/nav>/)?.[0] ?? '';
  assert.match(nav, /<a href="#m-seo">SEO <span class="ct"><b>1 critical, 3 high<\/b> &middot; 8<\/span><\/a>/);
  assert.match(nav, /<a href="#m-links">Links <span class="ct"><b>2 high<\/b> &middot; 2<\/span><\/a>/);
  assert.match(nav, /<a href="#findings">All findings <span class="ct">10<\/span><\/a>/);
});

test('all findings: security header checks are shown under their own score, as their tile counts them', () => {
  const findings = [
    makeFinding({ check_id: 'security.headers.hsts_missing', module: 'security', title: 'No HSTS', severity: 'low', url: 'https://example.test/' }),
    makeFinding({ check_id: 'security.content.spam_terms', module: 'security', title: 'Spam terms', severity: 'high', url: 'https://example.test/' }),
  ];
  const run = makeRun({ findings, modules_requested: ['seo', 'security'] });
  run.modules = {
    security: { score: 67, coverage: 1, checks_total: 5, checks_run: 5, checks_skipped: 0, note: null },
    security_headers: { score: null, count: { passed: 2, of: 3 }, coverage: 1, checks_total: 5, checks_run: 5, checks_skipped: 0, note: '2 of 3 recommended headers set.' },
  };
  const out = renderHtml(run);
  const part = section(out, 'findings');
  assert.match(part, /<div class="panel mod" id="m-security"><div class="mod-h"><h3>Security<\/h3>/);
  assert.match(part, /<div class="panel mod" id="m-security_headers"><div class="mod-h"><h3>Security headers<\/h3><span class="sc t">2 of 3 recommended headers set<\/span>/);
  const security = part.slice(part.indexOf('id="m-security"'), part.indexOf('id="m-security_headers"'));
  assert.ok(security.includes('Spam terms') && !security.includes('No HSTS'));
  const byName = Object.fromEntries(tiles(out).map((t) => [/<h3>(?:<a [^>]+>)?([^<]+)/.exec(t)?.[1], t]));
  assert.match(byName.Security, /1 high<\/span>/);
  assert.ok(!byName.Security.includes('1 low'));
  assert.match(byName['Security headers'], /1 low<\/span>/);
  assertSafeHtml(out);
});

test('all findings: Info rows start closed and every other row starts open, so they print in any browser', () => {
  const out = renderHtml(makeRun());
  const rows = [...section(out, 'findings').matchAll(/<details class="f" id="[^"]+"( open)?>\s*<summary><span class="chip s-(\w+)">/g)].map((m) => [m[2], Boolean(m[1])]);
  assert.equal(rows.length, 7);
  for (const [severity, open] of rows) assert.equal(open, severity !== 'info', severity);
  const css = parseHtml(out).css;
  assert.match(css, /@media print\{[^@]*details::details-content\{content-visibility:visible;display:block\}/, 'browsers that can open a closed row on paper do');
  assert.match(css, /\.pnote\{display:none\}/);
  assert.match(css, /@media print\{[^@]*\.pnote\{display:block/);
  assert.match(css, /@supports selector\(::details-content\)\{\.pnote\{display:none !important\}\}/);
  assert.match(section(out, 'findings'), /<h4 class="band b-info">[\s\S]*?<\/h4>\s*<p class="pnote">Info rows are closed\./);
  assert.ok(!renderHtml(makeRun({ findings: makeRun().findings.slice(0, 3) })).includes('<p class="pnote">'), 'no note without Info rows');
});

test('all findings: a check found on many pages with the same evidence shows it once and a table of pages and source files', () => {
  const findings = Array.from({ length: 4 }, (_, i) => makeFinding({ check_id: 'seo.canonical.missing', title: 'No canonical', severity: 'low', url: `https://example.test/p${i}`, selector: 'link[rel=canonical]', evidence: { observed: 'No canonical link', expected: 'A canonical link' }, source: { file: `p${i}.html`, line: 3, route: `/p${i}` } }));
  const out = section(renderHtml(makeRun({ findings })), 'findings');
  assert.equal(out.match(/<span class="k">Observed<\/span><code>No canonical link<\/code>/g)?.length, 1, 'the shared evidence is shown once');
  assert.match(out, /<div class="shared"><p class="mf">Same evidence on every page:<\/p><div class="oe"><div><span class="k">Observed<\/span><code>No canonical link<\/code><\/div><div><span class="k">Expected<\/span><code>A canonical link<\/code><\/div><\/div><div class="loc"><span><span class="k">Selector<\/span><code>link\[rel=canonical\]<\/code><\/span><\/div><\/div>/);
  assert.match(out, /<div class="tw"><table class="pages"><thead><tr><th scope="col">Page<\/th><th scope="col">Source<\/th><\/tr><\/thead><tbody>/);
  const rows = [...out.matchAll(/<tr><td><a class="u" href="([^"]+)"[^>]*>[^<]+<\/a><\/td><td><code class="p">([^<]+)<\/code> <span class="k">Route<\/span><code class="p">([^<]+)<\/code><\/td><\/tr>/g)].map((m) => [m[1], m[2], m[3]]);
  assert.deepEqual(rows, [0, 1, 2, 3].map((i) => [`https://example.test/p${i}`, `p${i}.html:3`, `/p${i}`]));
  assert.ok(!out.includes('<div class="hit">'));

  const differing = makeRun().findings.slice(4, 6);
  const broken = section(renderHtml(makeRun({ findings: differing })), 'findings');
  assert.equal(broken.match(/<div class="hit">/g)?.length, 2, 'too much differs for a table, so each page gets its own box');
  assert.ok(!broken.includes('<table'));
  assertSafeHtml(renderHtml(makeRun({ findings })));
});

test('a module with hundreds of findings keeps one row per check and caps the pages it lists', () => {
  const findings = Array.from({ length: 400 }, (_, i) => makeFinding({ check_id: `seo.c${i % 4}`, title: `Problem ${i % 4}`, severity: 'low', url: `https://example.test/p${i}` }));
  const out = renderHtml(makeRun({ findings }));
  const part = section(out, 'findings');
  assert.equal(part.match(/<details class="f"/g)?.length, 4);
  assert.equal(part.match(/<tr><td>/g)?.length, 40);
  assert.equal(part.match(/\+90 more findings not shown\./g)?.length, 4);
  assert.match(part, /<h4 class="band b-low">.*Low <span class="x">&middot; 4 checks, 400 findings<\/span><\/h4>/);
  assertSafeHtml(out);
});

test('links: only http and https URLs become links, with rel noopener noreferrer nofollow; the rest are links within the report', () => {
  const urls = ['https://example.test/ok', 'http://example.test/plain', 'javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,<script>alert(1)</script>', 'ftp://example.test/x', '//example.test/x', '/relative', 'not a url'];
  const findings = urls.map((url) => makeFinding({ url, selector: url, doc_ref: url, related_urls: [url] }));
  const out = renderHtml(makeRun({ findings }));
  assertSafeHtml(out);
  const hrefs = [...out.matchAll(/<a [^>]*href="([^"]*)"[^>]*>/g)].map((m) => m[1]);
  assert.ok(hrefs.includes('https://example.test/ok') && hrefs.includes('http://example.test/plain'));
  assert.ok(hrefs.every((href) => /^https?:\/\//.test(href) || /^#[\w.-]+$/.test(href)), hrefs.join(' '));
  for (const text of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'ftp://example.test/x', '/relative', 'not a url']) {
    assert.ok(out.includes(`<span class="u">${text}</span>`), `${text} should be plain text`);
  }
  assert.ok(out.includes('<span class="u">data:text/html,&lt;script&gt;alert(1)&lt;/script&gt;</span>'));
  assert.equal(out.match(/rel="noopener noreferrer nofollow"/g)?.length, hrefs.filter((href) => !href.startsWith('#')).length);
});

test('a run saved by an older version renders: no notes, no counts, findings without a module, no Core Web Vitals', () => {
  const run = makeRun();
  run.modules = { seo: { score: 78, coverage: 0.94, checks_total: 34, checks_run: 32, checks_skipped: 2 }, links: { score: null, coverage: 0.8, checks_total: 10, checks_run: 8, checks_skipped: 2 } };
  for (const finding of run.findings) delete (/** @type {any} */ (finding)).module;
  delete (/** @type {any} */ (run)).core_web_vitals;
  delete (/** @type {any} */ (run.crawl)).unreadable_pages;
  run.checks.push(/** @type {any} */ ({ id: 'seo.retired.check', module: 'seo', status: 'skipped', applicable: 0, passed: 0, failed: 0 }));
  run.findings.push(makeFinding({ check_id: 'seo.retired.check', title: 'A check this version no longer has', severity: 'low' }));
  const out = renderHtml(run);
  assertSafeHtml(out);
  assert.deepEqual(sectionIds(out), ['summary', 'scores', 'top-fixes', 'findings', 'scope', 'layers', 'not-run', 'method']);
  assert.match(out, /A check this version no longer has/);
  assert.match(section(out, 'not-run'), /<td><code>seo\.retired\.check<\/code><\/td><td>Skipped<\/td><td>No reason recorded\.<\/td>/);
  assert.equal(section(out, 'findings').match(/<details class="f"/g)?.length, 8);
  // Findings without a module are placed by their check id, under the module whose tile counts them.
  const modules = [...section(out, 'findings').matchAll(/<div class="panel mod" id="([^"]+)"><div class="mod-h"><h3>([^<]*)<\/h3>/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(modules, [['m-seo', 'SEO'], ['m-links', 'Links']]);
  const [seo, links] = tiles(out);
  assert.deepEqual([...seo.matchAll(/<\/svg>(\d+ \w+)<\/span>/g)].map((m) => m[1]), ['1 critical', '3 high', '1 medium', '3 low', '1 info']);
  assert.deepEqual([...links.matchAll(/<\/svg>(\d+ \w+)<\/span>/g)].map((m) => m[1]), ['2 high']);
  assert.ok(!out.includes('No findings'));
  assert.match(out, /<a href="#m-seo">SEO <span class="ct">/);
});

test('a blocked or truncated crawl is repeated under the summary, so a written summary cannot hide it', () => {
  assert.ok(!section(renderHtml(makeRun()), 'summary').includes('class="warn"'));
  const out = renderHtml(makeRun({ crawl: { truncated: true, unreadable_pages: 2, blocked: { reason: 'rate_limited', url: 'https://example.test/x', status: 429 } } }), { executiveSummary: 'All good.' });
  const part = textOf(section(out, 'summary'));
  assert.match(part, /Blocked: The crawl stopped early at https:\/\/example\.test\/x \(HTTP 429\)/);
  assert.match(part, /Page limit reached: Yes\./);
  assert.match(part, /Pages not read: 2 pages could not be read/);
  assert.match(section(out, 'summary'), /<a href="#scope">Scope and limits<\/a><\/div>/);
  assertSafeHtml(out);
});

test('a finding whose module and check id name nothing is listed under "Other", never under an empty heading', () => {
  const finding = makeFinding({ check_id: '', title: 'Odd finding' });
  delete (/** @type {any} */ (finding)).module;
  const out = renderHtml(makeRun({ findings: [finding] }));
  assertSafeHtml(out);
  assert.match(section(out, 'findings'), /<div class="panel mod" id="m--0"><div class="mod-h"><h3>Other<\/h3>/);
  assert.match(out, /<a href="#m--0">Other <span class="ct">/);
  assert.ok(!/<h3><\/h3>|<a href="#[^"]*"> </.test(out));
});

test('"Same evidence on every page" is decided over all the findings of a check, not only the shown ones', () => {
  const same = (i) => makeFinding({ check_id: 'seo.canonical.missing', title: 'No canonical', severity: 'low', url: `https://example.test/p${i}`, selector: 'link[rel=canonical]', evidence: { observed: 'No canonical link', expected: 'A canonical link' } });
  const odd = makeFinding({ check_id: 'seo.canonical.missing', title: 'No canonical', severity: 'low', url: 'https://example.test/p9', selector: 'link[rel=canonical]', evidence: { observed: 'Canonical outside the head', expected: 'A canonical link' } });
  const out = section(renderHtml(makeRun({ findings: [same(0), same(1), odd] }), { maxUrlsPerCheck: 2 }), 'findings');
  assert.match(out, /\+1 more finding not shown\./);
  assert.match(out, /<p class="mf">Same evidence on every page:<\/p><div class="oe"><div><span class="k">Expected<\/span><code>A canonical link<\/code><\/div><\/div>/);
  assert.ok(!/Same evidence on every page:[\s\S]*?<span class="k">Observed<\/span>/.test(out.slice(0, out.indexOf('<table'))), 'the observed value differs on a page left out, so it is not called the same');
  assert.match(out, /<th scope="col">Page<\/th><th scope="col">Observed<\/th><\/tr>/);
  assert.equal(out.match(/<td><code class="p">No canonical link<\/code><\/td>/g)?.length, 2, 'evidence in a column (often an address) may break anywhere');
});

test('generated ids never collide, and the safety check refuses a duplicate id or a second style block', () => {
  const findings = ['x0', 'c--0', '<bad id>', '9lives', 'x0.y'].map((checkId, i) => makeFinding({ check_id: checkId, title: `Check ${i}`, url: `https://example.test/${i}` }));
  const out = renderHtml(makeRun({ findings }));
  assertSafeHtml(out);
  const ids = [...out.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.includes('c-x0') && ids.includes('c-x0.y'));
  assert.equal(ids.filter((id) => id.startsWith('c--')).length, 2, 'an unsafe or digit-first check id falls back to its index');
  assert.ok(ids.includes('c-c--0'), 'a check id that looks like a fallback keeps its prefix, so it cannot take one');
  assert.throws(() => assertSafeHtml(out.replace('id="c-x0"', 'id="c-x0.y"')), /duplicate id/);
  assert.throws(() => assertSafeHtml(out.replace('</head>', '<style>p{}</style></head>')), /exactly one <style>/);
});

test('long unbroken text from a page or the profile wraps instead of widening the page', () => {
  const css = parseHtml(renderHtml(makeRun())).css;
  const rule = /(?:^|\n)([^{}\n]+)\{overflow-wrap:anywhere\}/.exec(css)?.[1].split(',') ?? [];
  for (const selector of ['.brand', 'h1', 'h2', 'h3', 'h4', '.ft', '.found', '.dobox p', '.reason', 'dd', 'li']) assert.ok(rule.includes(selector), selector);
  // In a table, words and codes stay whole so a wide table scrolls in its wrapper instead of breaking "Replaced" into "Replace d";
  // addresses and file paths still break anywhere.
  assert.ok(!rule.includes('td'));
  assert.match(css, /\ntd,td code\{overflow-wrap:break-word\}\ncode\.p\{overflow-wrap:anywhere\}/);
  assert.match(css, /\.u\{overflow-wrap:anywhere;word-break:break-word\}/);
  const long = renderHtml(makeRun({ findings: [makeFinding({ title: 'T'.repeat(305) })] }), { brandName: 'B'.repeat(400) });
  assert.match(long, /<span class="ft">T{305}<\/span>/);
  assertSafeHtml(long);
});

test('a link to an Info row lands on its summary line', () => {
  const out = renderHtml(makeRun());
  assert.match(section(out, 'top-fixes'), /<a href="#c-seo\.title\.too_long">/);
  assert.match(out, /<details class="f" id="c-seo\.title\.too_long">\n<summary>/, 'the id is on the row, whose first line is the summary');
  assert.match(parseHtml(out).css, /\.f\{[^}]*scroll-margin-top/);
});
