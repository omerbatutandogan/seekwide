import assert from 'node:assert/strict';
import { test } from 'node:test';

import { extractPage } from '../../../plugin/server/src/extract/page.js';
import { makeFetch, makeInput } from '../../extract/fetch-result.js';
import { SITE, makePage, makeRedirect } from '../../helpers/factories.js';
import { audit } from './helpers.js';

/** @import { CanonicalRef } from '../../../plugin/server/src/types.js' */

/**
 * @param {string} href
 * @param {Partial<CanonicalRef>} [overrides]
 * @returns {CanonicalRef}
 */
function canonical(href, overrides = {}) {
  const resolved = href.trim() === '' ? null : new URL(href, SITE);
  const url = resolved && (resolved.protocol === 'http:' || resolved.protocol === 'https:') ? resolved.href : null;
  return { href, url, source: 'html', in_head: true, line: 7, ...overrides };
}

/**
 * The record the crawler makes of a page with this markup and these `Link` header lines.
 * @param {string} path
 * @param {{head?: string, body?: string, link?: string[]}} parts
 */
function crawled(path, { head = '', body = '', link = [] }) {
  return extractPage(makeInput(makeFetch({ url: `${SITE}${path}`, html: `<html><head>${head}</head><body>${body}</body></html>`, headerLines: { link } })));
}

const NOINDEX = { indexable: false, reasons: ['noindex_meta'] };
const ELSEWHERE = { indexable: false, reasons: ['canonical_elsewhere'] };

test('seo.canonical.missing fails indexable pages without an effective canonical', () => {
  const pages = [
    makePage({ url: `${SITE}/ok` }),
    makePage({ url: `${SITE}/header`, canonicals: [canonical(`${SITE}/header`, { source: 'header', line: null })] }),
    makePage({ url: `${SITE}/none`, canonicals: [] }),
    makePage({ url: `${SITE}/body-only`, canonicals: [canonical(`${SITE}/body-only`, { in_head: false })] }),
    makePage({ url: `${SITE}/hidden`, canonicals: [], indexability: NOINDEX }),
  ];
  const { units, failed, findings } = audit('seo.canonical.missing', { pages });
  assert.deepEqual(units, [`${SITE}/body-only`, `${SITE}/header`, `${SITE}/none`, `${SITE}/ok`]);
  assert.deepEqual(failed, [`${SITE}/body-only`, `${SITE}/none`]);
  assert.equal(findings[0].selector, 'link[rel=canonical]');
});

test('seo.canonical.missing says why a canonical about a variant of the page does not count', () => {
  const variant = (/** @type {string} */ href, /** @type {string[]} */ names) => canonical(href, { variant: names });
  const pages = [
    makePage({ url: `${SITE}/only`, canonicals: [], canonical_variants: [variant('/de/only', ['lang'])] }),
    makePage({ url: `${SITE}/body`, canonicals: [canonical('/body', { in_head: false })], canonical_variants: [variant('/print/body', ['media', 'type'])] }),
    makePage({ url: `${SITE}/both`, canonical_variants: [variant('/print/both', ['media'])] }),
    makePage({ url: `${SITE}/seven`, canonicals: [], canonical_variants: Array.from({ length: 7 }, (_, i) => variant(`/v${i}`, ['hreflang'])) }),
    makePage({ url: `${SITE}/none`, canonicals: [] }),
  ];
  const { failed, findings } = audit('seo.canonical.missing', { pages });
  assert.deepEqual(failed, [`${SITE}/body`, `${SITE}/none`, `${SITE}/only`, `${SITE}/seven`], 'one that counts next to a variant passes');
  const [body, none, only, seven] = findings;
  assert.equal(only.evidence.observed, 'Only canonicals that name a language, medium or format');
  assert.match(only.evidence.detail ?? '', /^Google does not use .*<link> href: \/de\/only \(has lang\)/);
  assert.equal(only.line, null, 'repo mode names the <head>, where the canonical belongs');
  assert.equal(body.evidence.observed, 'Canonical links exist but none is in the <head> with a valid URL');
  assert.match(body.evidence.detail ?? '', /<link> href: \/print\/body \(has media, type\)/);
  assert.deepEqual(seven.evidence.detail?.match(/\/v\d/g), ['/v0', '/v1', '/v2', '/v3', '/v4'], 'five are enough to find them');
  // Also how a record of a crawl made before rule set 0.3.8 looks: it has no canonical_variants.
  assert.equal(none.evidence.observed, 'No canonical link or header');
  assert.equal('detail' in none.evidence, false);
});

test('a page whose only canonical is about a variant stays indexable, and the finding quotes the Link header', () => {
  const page = crawled('/seite', { link: ['</de/seite>; rel="canonical"; hreflang="de"'] });
  const { failed, findings } = audit('seo.canonical.missing', { pages: [page] });
  assert.deepEqual(failed, [`${SITE}/seite`]);
  assert.match(findings[0].evidence.detail ?? '', /Link header: \/de\/seite \(has hreflang\)/);
});

test('a canonical after a long list of variants is still found', () => {
  const variants = Array.from({ length: 25 }, (_, i) => `<link rel="canonical" hreflang="x-${i}" href="/v${i}">`).join('');
  const pages = [crawled('/page', { head: `${variants}<link rel="canonical" href="${SITE}/page">` })];
  for (const id of ['seo.canonical.missing', 'seo.canonical.multiple']) {
    const { units, failed } = audit(id, { pages });
    assert.deepEqual([units, failed], [[`${SITE}/page`], []], id);
  }
});

test('the other canonical checks leave a canonical about a variant alone', () => {
  const pages = [
    crawled('/recipe', {
      head: `<link rel="canonical" href="${SITE}/recipe"><link rel="canonical" media="print" href="/print/recipe"><link rel="canonical" hreflang="de" href="https://other.test/rezept">`,
      body: '<link rel="canonical" type="application/pdf" href="">',
    }),
    crawled('/menu', { head: `<link rel="canonical" lang="de" href="${SITE}/gone">` }),
    makePage({ url: `${SITE}/gone`, status: 404, canonicals: [], indexability: { indexable: false, reasons: ['status_404'] } }),
  ];
  for (const name of ['multiple', 'outside_head', 'streamed_in_body', 'invalid', 'relative', 'cross_host']) {
    const { units, failed } = audit(`seo.canonical.${name}`, { pages });
    assert.deepEqual([units, failed], [[`${SITE}/recipe`], []], name);
  }
  assert.deepEqual(audit('seo.canonical.target_not_ok', { pages }).units, [], '/menu names no canonical that could lead to /gone');
});

test('a variant that Next.js streamed into the body is reported as a missing canonical, not as a streamed one', () => {
  const page = crawled('/n', { body: '<script>self.__next_f.push([1,"a"])</script><title>T</title><link rel="canonical" hreflang="de" href="/de/n">' });
  assert.deepEqual(audit('seo.canonical.streamed_in_body', { pages: [page] }).units, []);
  assert.deepEqual(audit('seo.canonical.missing', { pages: [page] }).failed, [`${SITE}/n`]);
});

test('seo.canonical.multiple fails conflicting canonicals but not a header and link that agree', () => {
  const pages = [
    makePage({
      url: `${SITE}/conflict`,
      canonicals: [canonical(`${SITE}/a`), canonical(`${SITE}/b`, { line: 9 })],
      indexability: ELSEWHERE,
    }),
    makePage({
      url: `${SITE}/agree`,
      canonicals: [canonical(`${SITE}/agree`, { source: 'header', line: null }), canonical(`${SITE}/agree`)],
    }),
    makePage({ url: `${SITE}/ignored-body`, canonicals: [canonical(`${SITE}/ignored-body`), canonical(`${SITE}/x`, { in_head: false })] }),
    makePage({ url: `${SITE}/none`, canonicals: [] }),
  ];
  const { units, failed, findings } = audit('seo.canonical.multiple', { pages });
  assert.deepEqual(units, [`${SITE}/agree`, `${SITE}/conflict`, `${SITE}/ignored-body`]);
  assert.deepEqual(failed, [`${SITE}/conflict`]);
  assert.equal(findings[0].line, 9);
  assert.deepEqual(findings[0].evidence.observed, [`${SITE}/a`, `${SITE}/b`]);
});

test('seo.canonical.outside_head fails a canonical link in the body and ignores header-only pages', () => {
  const pages = [
    makePage({ url: `${SITE}/body`, canonicals: [canonical(`${SITE}/body`, { in_head: false, line: 80 })] }),
    makePage({ url: `${SITE}/head` }),
    makePage({ url: `${SITE}/header-only`, canonicals: [canonical(`${SITE}/header-only`, { source: 'header', line: null })] }),
  ];
  const { units, failed, findings } = audit('seo.canonical.outside_head', { pages });
  assert.deepEqual(units, [`${SITE}/body`, `${SITE}/head`]);
  assert.deepEqual(failed, [`${SITE}/body`]);
  assert.equal(findings[0].line, 80);
});

test('seo.canonical.streamed_in_body fails a streamed canonical; outside_head and missing leave that page alone', () => {
  const pages = [
    makePage({ url: `${SITE}/streamed`, canonicals: [canonical(`${SITE}/streamed`, { in_head: false, streamed: true, line: 7 })] }),
    makePage({ url: `${SITE}/both`, canonicals: [canonical(`${SITE}/both`, { source: 'header', line: null }), canonical(`${SITE}/both`, { in_head: false, streamed: true })] }),
    makePage({ url: `${SITE}/body`, canonicals: [canonical(`${SITE}/body`, { in_head: false })] }),
    makePage({ url: `${SITE}/head` }),
    makePage({ url: `${SITE}/header-only`, canonicals: [canonical(`${SITE}/header-only`, { source: 'header', line: null })] }),
  ];
  const streamed = audit('seo.canonical.streamed_in_body', { pages });
  assert.deepEqual(streamed.units, [`${SITE}/body`, `${SITE}/both`, `${SITE}/head`, `${SITE}/streamed`]);
  assert.deepEqual(streamed.failed, [`${SITE}/both`, `${SITE}/streamed`]);
  const finding = streamed.findings.find((f) => f.url === `${SITE}/streamed`);
  assert.equal(finding?.line, 7);
  assert.equal(finding?.confidence, 'likely');
  const outside = audit('seo.canonical.outside_head', { pages });
  assert.deepEqual(outside.units, [`${SITE}/body`, `${SITE}/head`]);
  assert.deepEqual(outside.failed, [`${SITE}/body`]);
  const missing = audit('seo.canonical.missing', { pages });
  assert.deepEqual(missing.units, [`${SITE}/body`, `${SITE}/both`, `${SITE}/head`, `${SITE}/header-only`]);
  assert.deepEqual(missing.failed, [`${SITE}/body`]);
});

test('seo.canonical.invalid fails canonicals without a usable URL', () => {
  const pages = [
    makePage({ url: `${SITE}/empty`, canonicals: [canonical('')] }),
    makePage({ url: `${SITE}/js`, canonicals: [canonical('javascript:void(0)')] }),
    makePage({ url: `${SITE}/ok` }),
    makePage({ url: `${SITE}/none`, canonicals: [] }),
  ];
  const { units, failed } = audit('seo.canonical.invalid', { pages });
  assert.deepEqual(units, [`${SITE}/empty`, `${SITE}/js`, `${SITE}/ok`]);
  assert.deepEqual(failed, [`${SITE}/empty`, `${SITE}/js`]);
});

test('seo.canonical.relative fails hrefs that do not start with http:// or https://', () => {
  const pages = [
    makePage({ url: `${SITE}/rel`, canonicals: [canonical('/rel')] }),
    makePage({ url: `${SITE}/proto`, canonicals: [canonical('//example.test/proto')] }),
    makePage({ url: `${SITE}/abs`, canonicals: [canonical('HTTPS://example.test/abs')] }),
    makePage({ url: `${SITE}/none`, canonicals: [] }),
  ];
  const { units, failed, findings } = audit('seo.canonical.relative', { pages });
  assert.deepEqual(units, [`${SITE}/abs`, `${SITE}/proto`, `${SITE}/rel`]);
  assert.deepEqual(failed, [`${SITE}/proto`, `${SITE}/rel`]);
  assert.deepEqual(findings[1].evidence.observed, ['<link> href: /rel']);
});

test('seo.canonical.target_not_ok fails canonicals pointing at error, redirect, non-HTML or noindex targets', () => {
  const to = (/** @type {string} */ from, /** @type {string} */ target) =>
    makePage({ url: `${SITE}/${from}`, canonicals: [canonical(`${SITE}/${target}`)], indexability: ELSEWHERE });
  const pages = [
    to('p1', 'good'),
    to('p2', 'gone'),
    to('p3', 'moved'),
    to('p4', 'file'),
    to('p5', 'hidden'),
    to('p6', 'not-crawled'),
    makePage({ url: `${SITE}/self` }),
    makePage({ url: `${SITE}/good` }),
    makePage({ url: `${SITE}/gone`, status: 404, indexability: { indexable: false, reasons: ['status_404'] } }),
    makeRedirect(`${SITE}/moved`, `${SITE}/good`),
    makePage({ url: `${SITE}/file`, is_html: false, indexability: { indexable: false, reasons: ['not_html'] } }),
    makePage({ url: `${SITE}/hidden`, indexability: NOINDEX }),
  ];
  const { units, failed, findings } = audit('seo.canonical.target_not_ok', { pages });
  assert.deepEqual(units, [`${SITE}/p1`, `${SITE}/p2`, `${SITE}/p3`, `${SITE}/p4`, `${SITE}/p5`]);
  assert.deepEqual(failed, [`${SITE}/p2`, `${SITE}/p3`, `${SITE}/p4`, `${SITE}/p5`]);
  assert.match(findings.find((f) => f.url === `${SITE}/p5`)?.evidence.detail ?? '', /noindex/);
  assert.equal(findings[0].line, 7);
});

test('seo.canonical.target_not_ok has no unit when the crawler was refused on the target', () => {
  const page = makePage({ url: `${SITE}/p`, canonicals: [canonical(`${SITE}/wall`)], indexability: ELSEWHERE });
  const wall = makePage({
    url: `${SITE}/wall`,
    status: 503,
    is_html: false,
    fetch_error: 'bot_challenge',
    indexability: { indexable: false, reasons: ['fetch_error'] },
  });
  assert.equal(audit('seo.canonical.target_not_ok', { pages: [page, wall] }).stat.applicable, 0);

  const chained = makePage({ url: `${SITE}/q`, canonicals: [canonical(`${SITE}/hop`)], indexability: ELSEWHERE });
  const hop = makeRedirect(`${SITE}/hop`, `${SITE}/admin`, { final_status: 0, fetch_error: 'robots_disallowed' });
  const { units, failed } = audit('seo.canonical.target_not_ok', { pages: [chained, hop] });
  assert.deepEqual([units, failed], [[`${SITE}/q`], [`${SITE}/q`]]);
});

test('seo.canonical.target_not_ok has no unit when the canonicals conflict', () => {
  const page = makePage({ url: `${SITE}/p`, canonicals: [canonical(`${SITE}/gone`), canonical(`${SITE}/other`)] });
  const gone = makePage({ url: `${SITE}/gone`, status: 404, indexability: { indexable: false, reasons: ['status_404'] } });
  assert.equal(audit('seo.canonical.target_not_ok', { pages: [page, gone] }).stat.applicable, 0);
});

test('seo.canonical.cross_host fails canonicals on another host and accepts www variants', () => {
  const pages = [
    makePage({ url: `${SITE}/other`, canonicals: [canonical('https://another.test/other')], indexability: ELSEWHERE }),
    makePage({ url: `${SITE}/www`, canonicals: [canonical('https://www.example.test/www')], indexability: ELSEWHERE }),
    makePage({ url: `${SITE}/self` }),
    makePage({ url: `${SITE}/none`, canonicals: [] }),
  ];
  const { units, failed, findings } = audit('seo.canonical.cross_host', { pages });
  assert.deepEqual(units, [`${SITE}/other`, `${SITE}/self`, `${SITE}/www`]);
  assert.deepEqual(failed, [`${SITE}/other`]);
  assert.deepEqual(findings[0].evidence.observed, ['https://another.test/other']);
});
