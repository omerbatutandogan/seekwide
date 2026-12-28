import assert from 'node:assert/strict';
import { test } from 'node:test';

import { extractPage } from '../../plugin/server/src/extract/page.js';
import { assertWithin, cpuMs, cpuNow } from '../helpers/timing.js';
import { makeFetch, makeInput } from './fetch-result.js';

/**
 * Extract a record from an HTML string served at `url`.
 * @param {string} html
 * @param {{url?: string, siteHost?: string, includeSubdomains?: boolean}} [options]
 */
function page(html, options = {}) {
  const result = makeFetch({ html, url: options.url });
  return extractPage(makeInput(result, options));
}

test('titles: SVG titles are ignored, a title in <body> is still recorded', () => {
  const record = page(`<!doctype html><html><head><title>  Main
    title </title></head><body><svg><title>Icon</title></svg><title>Body title</title><title></title></body></html>`);
  assert.deepEqual(record.titles, ['Main title', 'Body title', '']);
  assert.deepEqual(page('<html><body><svg><title>Only icon</title></svg></body></html>').titles, []);
});

test('meta descriptions, viewport, html lang, Open Graph and Twitter fields', () => {
  const record = page(`<html lang=" tr "><head>
    <meta name="Description" content="  First
      description ">
    <meta name="description" content="Second">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta property="og:title" content="OG one"><meta property="og:title" content="OG two">
    <meta property="OG:Image" content="https://example.test/i.png">
    <meta name="twitter:card" content="summary"></head><body></body></html>`);
  assert.equal(record.html_lang, 'tr');
  assert.deepEqual(record.meta_descriptions, ['First description', 'Second']);
  assert.equal(record.viewport, 'width=device-width, initial-scale=1');
  assert.deepEqual(record.og, { title: 'OG one', image: 'https://example.test/i.png' });
  assert.deepEqual(record.twitter, { card: 'summary' });
  const bare = page('<html lang=""><head></head><body></body></html>');
  assert.equal(bare.html_lang, null);
  assert.equal(bare.viewport, null);
  assert.deepEqual(bare.meta_descriptions, []);
});

test('meta robots and googlebot meta are read in any letter case; other agents are not', () => {
  const record = page(`<head><META NAME="ROBOTS" CONTENT="NoIndex, NoFollow">
    <meta name="GoogleBot" content="noarchive"><meta name="bingbot" content="noimageindex"></head>`);
  assert.deepEqual(record.meta_robots, ['noindex', 'nofollow', 'noarchive']);
  assert.deepEqual(page('<head><meta name="robots" content="index, follow"></head>').meta_robots, ['index', 'follow']);
});

test('<base href> changes how relative links, images and canonicals resolve', () => {
  const html = `<head><base href="https://example.test/docs/"><link rel="canonical" href="intro"></head>
    <body><a href="guide">Guide</a><a href="/root">Root</a><img src="pic.png" alt="p"></body>`;
  const record = page(html);
  assert.equal(record.canonicals[0].url, 'https://example.test/docs/intro');
  assert.deepEqual(record.links.map((l) => l.url), ['https://example.test/docs/guide', 'https://example.test/root']);
  assert.equal(record.images[0].url, 'https://example.test/docs/pic.png');
  const without = page(html.replace('<base href="https://example.test/docs/">', ''));
  assert.equal(without.canonicals[0].url, 'https://example.test/intro');
  assert.equal(without.links[0].url, 'https://example.test/guide');
});

test('a <base> that is relative resolves against the page; a javascript: base is ignored', () => {
  assert.equal(page('<head><base href="/sub/"></head><body><a href="x">x</a></body>').links[0].url, 'https://example.test/sub/x');
  assert.equal(page('<head><base href="javascript:alert(1)"></head><body><a href="x">x</a></body>').links[0].url, 'https://example.test/x');
});

test('canonicals: in <head> versus in <body>, several of them, raw href kept', () => {
  const record = page(`<html><head><link rel="canonical" href="/a"><link rel="Canonical Alternate" href="https://example.test/b">
    </head><body><link rel="canonical" href="/c"><link rel="canonical" href="javascript:void(0)"></body></html>`);
  assert.deepEqual(record.canonicals.map((c) => [c.href, c.url, c.in_head, c.source]), [
    ['/a', 'https://example.test/a', true, 'html'],
    ['https://example.test/b', 'https://example.test/b', true, 'html'],
    ['/c', 'https://example.test/c', false, 'html'],
    ['javascript:void(0)', null, false, 'html'],
  ]);
  assert.deepEqual(page('<head><link rel="stylesheet" href="/s.css"></head>').canonicals, []);
});

test('a canonical after an element that closes <head> is outside <head>', () => {
  const record = page('<html><head><title>x</title><div>oops</div><link rel="canonical" href="/a"></head><body></body></html>');
  assert.equal(record.canonicals[0].in_head, false);
});

test('hreflang alternates from link elements', () => {
  const record = page('<head><link rel="alternate" hreflang="tr" href="/tr/"><link rel="alternate" href="/feed"></head>');
  assert.deepEqual(record.hreflang, [{ hreflang: 'tr', href: '/tr/', url: 'https://example.test/tr/', source: 'html', in_head: true }]);
});

test('anchors: missing, empty, javascript:, mailto: and fragment-only hrefs', () => {
  const record = page(`<body>
<a>No href</a>
<a href="">Empty</a>
<a href="JavaScript:void(0)" onclick="go()">JS</a>
<a href="mailto:a@example.test">Mail</a>
<a href="#top">Top</a>
</body>`);
  assert.deepEqual(record.links.map((l) => [l.href, l.url, l.internal, l.has_onclick]), [
    ['', null, false, false],
    ['', null, false, false],
    ['JavaScript:void(0)', null, false, true],
    ['mailto:a@example.test', null, false, false],
    ['#top', 'https://example.test/page', true, false],
  ]);
});

test('anchors: image alt becomes text, aria-label and rel tokens are recorded', () => {
  const record = page(`<body><a href="/home"><img src="logo.png" alt="Home page"></a>
    <a href="/x" aria-label="  Close dialog "><svg></svg></a>
    <a href="/y" rel="NoFollow  UGC">Read <b>more</b>
      now</a><a href="/z" aria-label="   "><img src="i.png"></a></body>`);
  assert.deepEqual(record.links.map((l) => [l.text, l.aria_label, l.rel]), [
    ['Home page', null, []],
    ['', 'Close dialog', []],
    ['Read more now', null, ['nofollow', 'ugc']],
    ['', null, []],
  ]);
});

test('rel values on a link are divided at spaces and commas', () => {
  const record = page(`<body><a href="/a" rel="NoFollow, ugc">a</a><a href="/b" rel="noopener,,noreferrer">b</a>
    <a href="/c" rel="no,follow">c</a><a href="/d">d</a></body>`);
  assert.deepEqual(record.links.map((l) => l.rel), [['nofollow', 'ugc'], ['noopener', 'noreferrer'], ['no', 'follow'], []]);
});

test('anchors: the aria-label of a contained element is the link text; an unlabelled icon leaves it empty', () => {
  const record = page(`<body><a href="/"><svg role="img" aria-label="Brand Name" viewBox="0 0 1 1"><path d="M0 0"></path></svg></a>
    <a href="/menu"><i class="icon" aria-label=" Menu "></i></a>
    <a href="/t"><svg><title>Pricing</title><path d="M0 0"></path></svg></a>
    <a href="/both"><span aria-label="Docs">hidden words</span> for you</a>
    <a href="/none"><svg viewBox="0 0 1 1"><path d="M0 0"></path></svg></a>
    <a href="/blank"><svg aria-label="   "></svg></a></body>`);
  assert.deepEqual(record.links.map((l) => [l.text, l.aria_label]), [
    ['Brand Name', null],
    ['Menu', null],
    ['Pricing', null],
    ['Docs for you', null],
    ['', null],
    ['', null],
  ]);
});

test('anchors: labels on images, hidden elements and non-text elements; headings do not read labels', () => {
  const record = page(`<body><a href="/a"><img src="l.png" aria-label="Brand"></a>
    <a href="/b"><img src="l.png" alt="Logo" aria-label="Brand"></a>
    <a href="/c"><svg aria-hidden="true" aria-label="Ghost"></svg></a>
    <a href="/d"><script aria-label="No">x()</script><style aria-label="No">a{}</style></a>
    <a href="/e"><span aria-label="   ">words</span></a>
    <a href="/f"><img src="l.png" alt="Logo"></a>
    <h1><a href="/" aria-label="Go to homepage">Acme</a></h1><h2><div aria-label="Welcome"></div></h2></body>`);
  assert.deepEqual(record.links.slice(0, 6).map((l) => l.text), ['Brand', 'Brand', '', '', 'words', 'Logo']);
  assert.deepEqual(record.headings.map((h) => h.text), ['Acme', '']);
});

test('canonicals: one that Next.js streamed into the body is marked streamed and stays outside the head', () => {
  const streamed = '<title>T</title><meta name="description" content="D"><link rel="canonical" href="/x">';
  /** @param {string} html */
  const flags = (html) => page(html).canonicals.map((c) => [c.in_head, c.streamed]);
  const body = (/** @type {string} */ script) => `<html><head></head><body><h1>A</h1>${script}${streamed}</body></html>`;
  assert.deepEqual(flags(body('<script>self.__next_f.push([1,"a"])</script>')), [[false, true]]);
  assert.deepEqual(flags(body('<script>(self.__next_f=self.__next_f||[]).push([0])</script>')), [[false, true]]);
  // Not Next.js data scripts: other code, a comment, JSON-LD, a non-script type, an external file.
  for (const script of [
    '<script>var a = 1;</script>',
    '<script>/* self.__next_f */</script>',
    '<script type="application/ld+json">{"articleBody":"self.__next_f.push( is Next.js"}</script>',
    '<script type="text/plain">self.__next_f.push([1])</script>',
    '<script src="/self.__next_f.js"></script>',
  ]) assert.deepEqual(flags(body(script)), [[false, undefined]], script);
  // The title stayed in the head, so the canonical was not streamed: the head was closed early.
  assert.deepEqual(
    flags('<html><head><title>T</title><script>self.__next_f.push([1,"a"])</script><img src="a.png"><link rel="canonical" href="/x"></head><body></body></html>'),
    [[false, undefined]],
  );
  // A head canonical on a Next.js page is an ordinary head canonical.
  assert.deepEqual(flags('<html><head><link rel="canonical" href="/x"></head><body><script>self.__next_f.push([1,"a"])</script></body></html>'), [[true, undefined]]);
});

test('anchors: internal versus external, subdomains with and without includeSubdomains', () => {
  const html = `<body><a href="https://www.example.test/a">www</a><a href="https://blog.example.test/b">sub</a>
    <a href="https://other.test/c">other</a><a href="https://notexample.test/d">lookalike</a></body>`;
  assert.deepEqual(page(html).links.map((l) => l.internal), [true, false, false, false]);
  assert.deepEqual(page(html, { includeSubdomains: true }).links.map((l) => l.internal), [true, true, false, false]);
});

test('anchors: title attribute is trimmed and clipped; null when missing, empty or blank', () => {
  const long = 'b'.repeat(400);
  const record = page(`<body><a href="/a" title="  Pricing plans  "><svg></svg></a><a href="/b" title="">b</a>
    <a href="/c" title="   ">c</a><a href="/d">d</a><a href="/e" title="${long}">e</a></body>`);
  assert.deepEqual(record.links.slice(0, 4).map((l) => l.title_attr), ['Pricing plans', null, null, null]);
  assert.equal(record.links[4].title_attr?.length, 300);
  assert.equal(record.links[4].title_attr?.endsWith('…'), true);
});

test('anchors: tracking parameters are removed from the normalized URL, raw href is kept', () => {
  const [link] = page('<body><a href="/p?utm_source=x&id=2#frag">p</a></body>').links;
  assert.equal(link.href, '/p?utm_source=x&id=2#frag');
  assert.equal(link.url, 'https://example.test/p?id=2');
});

test('images: missing alt is null, empty alt is kept, srcset on img and on <picture> source', () => {
  const record = page(`<body><img src="/a.png"><img src="/b.png" alt="" width="10" height="20" loading="lazy">
    <img src="/c.png" alt="C" srcset="/c2.png 2x"><picture><source srcset="/d.webp" type="image/webp"><img src="/d.png" alt="D"></picture>
    <picture><source media="(min-width: 1px)"><img alt="E"></picture></body>`);
  assert.deepEqual(record.images.map((i) => [i.src, i.alt, i.has_srcset]), [
    ['/a.png', null, false],
    ['/b.png', '', false],
    ['/c.png', 'C', true],
    ['/d.png', 'D', true],
    ['', 'E', false],
  ]);
  assert.deepEqual([record.images[1].width, record.images[1].height, record.images[1].loading], ['10', '20', 'lazy']);
  assert.equal(record.images[4].url, null);
});

const MIXED_HTML = `<head><link rel="stylesheet" href="http://cdn.test/s.css"><link rel="icon" href="http://cdn.test/i.ico">
  <script src="http://cdn.test/s.js"></script></head><body>
  <img src="http://cdn.test/i.png"><img src="https://cdn.test/ok.png"><iframe src="http://cdn.test/f"></iframe>
  <video src="http://cdn.test/v.mp4"><source src="http://cdn.test/v.webm"></video><audio src="http://cdn.test/a.mp3"></audio>
  <embed src="http://cdn.test/e.swf"><object data="http://cdn.test/o.pdf"></object><img src="http://cdn.test/i.png">
  <a href="http://cdn.test/link">not a subresource</a></body>`;

test('mixed content: http subresources on an https page, once each', () => {
  assert.deepEqual(page(MIXED_HTML).mixed_content, [
    'http://cdn.test/s.css', 'http://cdn.test/s.js', 'http://cdn.test/i.png', 'http://cdn.test/f',
    'http://cdn.test/v.mp4', 'http://cdn.test/v.webm', 'http://cdn.test/a.mp3', 'http://cdn.test/e.swf', 'http://cdn.test/o.pdf',
  ]);
});

test('mixed content: none on an http page, and a relative URL under an http <base> counts', () => {
  assert.deepEqual(page(MIXED_HTML, { url: 'http://example.test/page' }).mixed_content, []);
  assert.deepEqual(page('<head><base href="http://example.test/"></head><body><img src="x.png"></body>').mixed_content, ['http://example.test/x.png']);
  assert.deepEqual(page('<body><img src="/x.png"></body>').mixed_content, []);
});

test('mixed content is capped at 20 URLs', () => {
  const imgs = Array.from({ length: 30 }, (_, i) => `<img src="http://cdn.test/${i}.png">`).join('');
  assert.equal(page(`<body>${imgs}</body>`).mixed_content.length, 20);
});

test('JSON-LD: object, array, @graph, @type arrays, invalid and empty scripts', () => {
  const record = page(`<head>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization"}</script>
<script type="application/ld+json">[{"@type":"WebSite"},{"@type":["Product","Thing"]}]</script>
<script type="Application/LD+JSON; charset=utf-8">{"@graph":[{"@type":"BreadcrumbList"},{"@type":"Organization"}]}</script>
<script type="application/ld+json">{"@type": "Broken",}</script>
<script type="application/ld+json">   </script>
<script type="text/javascript">var x = {"@type": "NotJsonLd"};</script>
</head>`);
  assert.equal(record.jsonld.length, 5);
  assert.deepEqual(record.jsonld.map((b) => [b.valid, b.types, b.line]), [
    [true, ['Organization'], 2],
    [true, ['WebSite', 'Product', 'Thing'], 3],
    [true, ['BreadcrumbList', 'Organization'], 4],
    [false, [], 5],
    [false, [], 6],
  ]);
  assert.equal(record.jsonld[0].error, null);
  assert.equal(typeof record.jsonld[3].error, 'string');
  assert.equal(record.jsonld[4].error, 'Empty JSON-LD script');
});

test('headings: levels, text with image alt, line numbers', () => {
  const record = page('<body>\n<h1>Main <img alt="logo"></h1>\n<h3>  Sub\n heading </h3>\n<svg><h2>no</h2></svg></body>');
  assert.deepEqual(record.headings.slice(0, 2), [
    { level: 1, text: 'Main logo', line: 2 },
    { level: 3, text: 'Sub heading', line: 3 },
  ]);
});

test('line numbers are 1-based lines of the decoded source', () => {
  const record = page('<!doctype html>\n<html>\n<head>\n<title>T</title>\n<link rel="canonical" href="/c">\n</head>\n<body>\n<a href="/x">x</a>\n<img src="/i.png">\n</body></html>');
  assert.equal(record.canonicals[0].line, 5);
  assert.equal(record.links[0].line, 8);
  assert.equal(record.images[0].line, 9);
});

test('visible text excludes script, style, noscript, template, svg and <head>', () => {
  const record = page(`<html><head><title>Head words</title></head><body>
    <p>Bir iki</p><script>var hidden = 1;</script><style>.x{}</style><noscript>No script</noscript>
    <template><p>Template text</p></template><svg><text>Svg text</text></svg><div>üç</div></body></html>`);
  assert.equal(record.text_excerpt, 'Bir iki üç');
  assert.equal(record.word_count, 3);
});

test('word count is right for Turkish text and block elements separate words', () => {
  const record = page("<body><p>Çağrı İstanbul'da yaşıyor; ışık, öğün 2026.</p><p>Son</p><div>söz</div>Ad<b>ım</b></body>");
  assert.equal(record.word_count, 10);
  assert.equal(record.text_excerpt, "Çağrı İstanbul'da yaşıyor; ışık, öğün 2026. Son söz Adım");
  assert.equal(page('<body>नमस्ते दुनिया</body>').word_count, 2);
});

test('text_hash ignores whitespace and letter case but not wording', () => {
  const a = page('<body><p>Hello   World</p>\n\n<p>Şehir</p></body>');
  const b = page('<body>\n<p>  HELLO world </p><p>şehir</p></body>');
  const c = page('<body><p>Hello World</p><p>Köy</p></body>');
  assert.equal(a.text_hash, b.text_hash);
  assert.match(a.text_hash, /^[0-9a-f]{40}$/);
  assert.notEqual(a.text_hash, c.text_hash);
  assert.equal(page('<body>  <script>x</script> </body>').text_hash, '');
});

test('clipping: titles and descriptions at 1000 characters, other strings at 300, excerpt at 2000', () => {
  const long = 'a'.repeat(1500);
  const record = page(`<head><title>${long}</title><meta name="description" content="${long}"></head>
    <body><h1>${long}</h1><a href="/x" aria-label="${long}">${long}</a><img src="/i" alt="${long}"><p>${'word '.repeat(1000)}</p></body>`);
  assert.equal(record.titles[0].length, 1000);
  assert.equal(record.titles[0].endsWith('…'), true);
  assert.equal(record.meta_descriptions[0].length, 1000);
  assert.equal(record.headings[0].text.length, 300);
  assert.equal(record.links[0].text.length, 300);
  assert.equal(record.links[0].aria_label?.length, 300);
  assert.equal(record.images[0].alt?.length, 300);
  assert.equal(record.text_excerpt.length, 2000);
  assert.ok(record.body_text.startsWith(record.text_excerpt) && record.body_text.endsWith(' word word') && record.body_text.length > 7000, 'the whole visible text, past the excerpt');
  assert.equal(page(`<body><p>${'word '.repeat(12_000)}</p></body>`).body_text.length, 50_000);
  const short = page('<head><title>Short</title></head>');
  assert.deepEqual(short.titles, ['Short']);
});

test('at most 5000 links and 2000 images are kept', () => {
  const links = '<a href="/l">l</a>'.repeat(5100);
  const images = '<img src="/i.png" alt="i">'.repeat(2100);
  const record = page(`<body>${links}${images}</body>`);
  assert.equal(record.links.length, 5000);
  assert.equal(record.images.length, 2000);
  const small = page(`<body>${'<a href="/l">l</a>'.repeat(10)}</body>`);
  assert.equal(small.links.length, 10);
});

test('nested headings extract in linear time', () => {
  // With 48,000 nested headings that each read their whole subtree, this took about 4 s of CPU, ten times the time of
  // the same markup in <section>s, which is timed first on the same machine, so the speed of the machine cancels out.
  const nested = (/** @type {string} */ tag, /** @type {string} */ text) => `<body>${`<${tag}><div>${text}`.repeat(48_000)}</body>`;
  const timed = (/** @type {string} */ html) => {
    const started = cpuNow();
    const record = page(html);
    return { record, ms: cpuNow() - started };
  };
  timed(nested('section', 'x'));
  const without = timed(nested('section', 'x')).ms;
  const { record, ms } = timed(nested('h2', 'x'));
  assert.equal(record.headings.length, 500);
  assert.equal(record.headings[0].text.length, 300);
  assertWithin(ms, 4 * without + 300, `48,000 nested headings with text (${Math.round(without)} ms as sections)`);
  timed(nested('section', ''));
  const withoutEmpty = timed(nested('section', '')).ms;
  assertWithin(timed(nested('h2', '')).ms, 4 * withoutEmpty + 300, `48,000 nested headings without text (${Math.round(withoutEmpty)} ms as sections)`);
});

test('nested headings parse the long style of each element once', () => {
  // Parsing it again for each heading around it took about 6 s of CPU, thirty times the time of the same markup in <section>s.
  const nested = (/** @type {string} */ tag) => `<body>${`<${tag}><div style="${'color:red;margin:0;'.repeat(60)}">`.repeat(800)}</body>`;
  page(nested('section'));
  const without = cpuMs(() => page(nested('section')));
  assertWithin(cpuMs(() => page(nested('h2'))), 4 * without + 300, `800 nested headings with a long style on each block (${Math.round(without)} ms as sections)`);
});

test('a heading reads a bounded part of a large subtree', () => {
  // 500 nested headings around 30,000 text elements: reading every subtree whole would visit 15 million elements and
  // took about 3.5 s of CPU, twenty times the time of the same markup in <section>s, which is timed first on the same
  // machine, so the speed of the machine cancels out.
  const around = (/** @type {string} */ tag) => `<body>${`<${tag}><div>`.repeat(500)}${'<span>word </span>'.repeat(30_000)}</body>`;
  page(around('section'));
  const without = cpuMs(() => page(around('section')));
  const started = cpuNow();
  const record = page(around('h2'));
  const elapsed = cpuNow() - started;
  assert.equal(record.headings.length, 500);
  assert.equal(record.headings[499].text.length, 300);
  assertWithin(elapsed, 5 * without + 300, `500 nested headings around 30,000 text elements (${Math.round(without)} ms as sections)`);
});

test('bounded text collection still reads the whole text of an indented card link', () => {
  const indent = `\n${' '.repeat(60)}`;
  const nested = Array.from({ length: 40 }, () => `${indent}<div>`).join('');
  const record = page(`<body><a href="/card">${nested}${indent}<img alt="Photo">${indent}<h3>Card title</h3>${indent}<p>Short summary</p>${'</div>'.repeat(40)}</a></body>`);
  assert.equal(record.links[0].text, 'Photo Card title Short summary');
  const words = Array.from({ length: 200 }, (_, i) => `w${i}`).join(' ');
  assert.equal(page(`<body><h1>${words}</h1></body>`).headings[0].text.length, 300);
});

test('a line break or a block divides the words of a heading and of a link, an inline element does not (rule set 0.3.9)', () => {
  /** Markup, its text, and its text in rule set 0.3.8 where that was another. @type {[string, string, string?][]} */
  const rows = [
    ['Nos<br/>horaires', 'Nos horaires', 'Noshoraires'],
    ['<b>Read<br></b>more', 'Read more', 'Readmore'],
    ['<div>Yeni</div><div>Tarifesi</div>', 'Yeni Tarifesi', 'YeniTarifesi'],
    ['Boats<div style="color:red">for hire</div>today', 'Boats for hire today', 'Boatsfor hiretoday'],
    ['<div><div>Sails</div></div><ul><li>ropes</li><li>paint</li></ul>', 'Sails ropes paint', 'Sailsropespaint'],
    ['<table><tr><td>Mon</td><td>Tue</td></tr></table>', 'Mon Tue', 'MonTue'],
    ['Preise 2025<br>2026', 'Preise 2025 2026', 'Preise 20252026'],
    // The page shows two words, so a word that a break cuts is two, with a soft hyphen before the break too.
    ['Fahr<br>plan', 'Fahr plan', 'Fahrplan'],
    ['Donau&shy;<br>dampf', 'Donau\u00AD dampf', 'Donau\u00ADdampf'], ['문의<br>하기', '문의 하기', '문의하기'], ['会社概要<br>ABOUT 2026', '会社概要 ABOUT 2026', '会社概要ABOUT 2026'],
    // In a writing system without spaces between words, a break is no sign that a word ends. ー belongs to two of them, 𠮷 is a rare character.
    ['東京の<br>歯医者', '東京の歯医者'], ['冬の<br>時刻表', '冬の時刻表'], ['会社<br>概要', '会社概要'], ['日本<div>料理</div>', '日本料理'],
    ['お問い<br>合わせ', 'お問い合わせ'], ['ตาราง<br>เวลา', 'ตารางเวลา'], ['サーバー<br>構築', 'サーバー構築'], ['<div>𠮷</div><div>𠮷野家</div>', '𠮷𠮷野家'],
    ['東京の<br>\n  歯医者', '東京の 歯医者'],
    ['2026<br>年', '2026 年', '2026年'],
    ['<span>Win</span>ter', 'Winter'], ['Win<wbr>ter', 'Winter'], ['<big>W</big>inter', 'Winter'], ['<x-letter>W</x-letter>inter', 'Winter'], ['H<sub>2</sub>O', 'H2O'],
    ['Win&shy;ter', 'Win\u00ADter'], ['Win\0ter', 'Winter'],
    // The letters of an animated heading, and a class, which says nothing here.
    ['<div style="display:inline-block">Win</div><div style="DISPLAY: inline-block">ter</div>', 'Winter'], ['<div style="display: contents">Win</div><p style="display:contents">ter</p>', 'Winter'],
    ['<span class="block">Winter</span><span class="block">Plan</span>', 'WinterPlan'],
    // An important display wins over a later one that is not (rule set 0.3.10).
    ['Win<div style="display:inline-block!important;display:block">ter</div>', 'Winter'], ['Win<div style="display:block!important;display:inline">ter</div>', 'Win ter'],
    ['<br>', ''],
    // A field's text is left out, and a side comment or a capital in another element divides, only in the words that label a field (rule set 0.3.11).
    ['Win<small>ter</small>', 'Winter'], ['Win<b>Ter</b>', 'WinTer'], ['Boats <button>for</button> hire', 'Boats for hire'], ['Boats <textarea>for</textarea> hire', 'Boats for hire'], ['Boats <select><option>for</option></select> hire', 'Boats for hire'],
    // Breaks and blocks take nothing from the part of a large card that is read.
    [`${'<div></div>'.repeat(2000)}<h3>Our boats</h3>`, 'Our boats'],
  ];
  for (const [markup, text] of rows) {
    const record = page(`<body><h1>${markup}</h1><a href="/x">${markup}</a></body>`);
    // A heading in a heading ends the first one, so the card is read as a link only.
    if (!markup.includes('<h3>')) assert.equal(record.headings[0].text, text, `heading: ${markup}`);
    assert.equal(record.links[0].text, text, `link: ${markup.slice(-80)}`);
  }
});

test('per-page caps keep the first entries in document order', () => {
  const repeat = (/** @type {string} */ s, /** @type {number} */ n) => Array.from({ length: n }, (_, i) => s.replaceAll('#', String(i))).join('');
  const record = page(`<head>${repeat('<title>T#</title>', 25)}${repeat('<meta name="description" content="D#">', 25)}
    ${repeat('<link rel="canonical" href="/c#">', 25)}${repeat('<link rel="alternate" hreflang="x-#" href="/h#">', 510)}
    <meta name="robots" content="${repeat('t#,', 60)}">
    ${repeat('<script type="application/ld+json">{"@type":"T#"}</script>', 110)}</head>
    <body>${repeat('<h2>H#</h2>', 510)}</body>`);
  assert.equal(record.titles.length, 20);
  assert.equal(record.titles[19], 'T19');
  assert.equal(record.meta_descriptions.length, 20);
  assert.equal(record.meta_descriptions[0], 'D0');
  assert.equal(record.canonicals.length, 20);
  assert.equal(record.canonicals[19].href, '/c19');
  assert.equal(record.hreflang.length, 500);
  assert.equal(record.meta_robots.length, 50);
  assert.equal(record.meta_robots[49], 't49');
  assert.equal(record.jsonld.length, 100);
  assert.equal(record.headings.length, 500);
  assert.equal(record.headings[499].text, 'H499');
  const under = page(`<head>${repeat('<title>T#</title>', 3)}</head><body>${repeat('<h2>H#</h2>', 3)}</body>`);
  assert.equal(under.titles.length, 3);
  assert.equal(under.headings.length, 3);
});

test('canonicals and hreflang from HTML and Link headers share one cap', () => {
  const html = `<head>${Array.from({ length: 19 }, (_, i) => `<link rel="canonical" href="/c${i}">`).join('')}</head>`;
  const lines = ['<https://example.test/h1>; rel="canonical"', '<https://example.test/h2>; rel="canonical"'];
  const record = extractPage(makeInput(makeFetch({ html, headerLines: { link: lines } })));
  assert.equal(record.canonicals.length, 20);
  assert.deepEqual(record.canonicals.slice(-2).map((c) => [c.source, c.href]), [['html', '/c18'], ['header', 'https://example.test/h1']]);
});

/** `count` canonical links with these attributes, to /${name}0, /${name}1 and so on. */
const canonicalLinks = (/** @type {string} */ name, /** @type {number} */ count, attributes = '') =>
  Array.from({ length: count }, (_, i) => `<link rel="canonical" ${attributes} href="/${name}${i}">`).join('');

test('canonicals about a variant of the page are kept apart and do not crowd out the canonical', () => {
  const print = page('<head><link rel="canonical" media="print" href="/page-on-paper"><link rel="canonical" href="/page"></head>');
  assert.deepEqual(print.canonicals.map((c) => [c.href, 'variant' in c]), [['/page', false]]);
  assert.deepEqual(print.canonical_variants?.map((c) => [c.href, c.variant]), [['/page-on-paper', ['media']]]);

  const blank = page('<head><link rel="canonical" hreflang="" type=" " href="/page"></head>');
  assert.deepEqual(blank.canonicals.map((c) => [c.href, 'variant' in c]), [['/page', false]], 'an attribute without a value names no variant');
  assert.equal('canonical_variants' in blank, false);

  const translated = page(`<head>${canonicalLinks('v', 25, 'hreflang="de" lang="de"')}<link rel="canonical" href="/page"></head>`);
  assert.deepEqual(translated.canonicals.map((c) => c.href), ['/page']);
  assert.equal(translated.canonical_variants?.length, 20);
  assert.deepEqual(translated.canonical_variants?.at(-1)?.variant, ['hreflang', 'lang']);
});

test('canonicals about a variant from HTML and Link headers share one cap of their own', () => {
  const lines = ['</h1>; rel="canonical"; hreflang="de"', '</h2>; rel="canonical"; hreflang="fr"', '</page>; rel="canonical"'];
  const record = extractPage(makeInput(makeFetch({ html: `<head>${canonicalLinks('v', 19, 'media="print"')}</head>`, headerLines: { link: lines } })));
  assert.equal(record.canonical_variants?.length, 20);
  assert.deepEqual(record.canonical_variants?.slice(-2).map((c) => [c.source, c.href]), [['html', '/v18'], ['header', '/h1']]);
  assert.deepEqual(record.canonicals.map((c) => c.href), ['/page']);
});

test('the canonicals are named as cut short only when the ordinary ones or those about a variant fill their places', () => {
  const caps = (/** @type {number} */ ordinary, /** @type {number} */ variants) =>
    page(`<head>${canonicalLinks('v', variants, 'media="print"')}${canonicalLinks('c', ordinary)}</head>`).limits_reached;
  assert.equal(caps(10, 10), undefined, 'all 20 were kept');
  assert.deepEqual(caps(1, 25), ['canonicals']);
  assert.deepEqual(caps(25, 1), ['canonicals']);
  assert.deepEqual(caps(25, 25), ['canonicals'], 'named once');
});

test('mixed content is empty when the page upgrades insecure requests', () => {
  const html = '<body><img src="http://cdn.test/i.png"></body>';
  const csp = (/** @type {string[]} */ lines) => extractPage(makeInput(makeFetch({ html, headerLines: { 'content-security-policy': lines } })));
  assert.deepEqual(csp(['upgrade-insecure-requests']).mixed_content, []);
  assert.deepEqual(csp(["default-src 'self'; Upgrade-Insecure-Requests"]).mixed_content, []);
  assert.deepEqual(csp(["default-src 'self'", 'upgrade-insecure-requests']).mixed_content, []);
  assert.deepEqual(csp(["default-src https:; block-all-mixed-content"]).mixed_content, ['http://cdn.test/i.png']);
  const meta = page('<head><meta http-equiv="Content-Security-Policy" content="upgrade-insecure-requests"></head><body><img src="http://cdn.test/i.png"></body>');
  assert.deepEqual(meta.mixed_content, []);
  // A CSP meta outside <head> is ignored by browsers.
  const inBody = page('<head></head><body><meta http-equiv="Content-Security-Policy" content="upgrade-insecure-requests"><img src="http://cdn.test/i.png"></body>');
  assert.deepEqual(inBody.mixed_content, ['http://cdn.test/i.png']);
  // Report-only policies change nothing.
  const reportOnly = extractPage(makeInput(makeFetch({ html, headerLines: { 'content-security-policy-report-only': ['upgrade-insecure-requests'] } })));
  assert.deepEqual(reportOnly.mixed_content, ['http://cdn.test/i.png']);
});

test('body_text is the page\'s own content: never its menus, header, footer or side blocks', () => {
  const framed = page(`<body><header><a href="/">Home</a> <a href="/blog">Blog</a></header>
    <nav><a href="/about">About us</a></nav>
    <div role="banner">Banner words</div>
    <p>Our cold brew coffee is steeped overnight.</p>
    <article><header><h2>Article heading stays</h2></header><p>Article text.</p><footer>Article footer stays</footer></article>
    <aside>Related posts</aside><div role="complementary">Sidebar</div><div role="navigation">Breadcrumbs</div>
    <footer><ul><li>Hugging Face</li><li>Crunchbase</li><li>Quora</li></ul></footer><div role="contentinfo">Copyright</div></body>`);
  assert.equal(framed.body_text, 'Our cold brew coffee is steeped overnight. Article heading stays Article text. Article footer stays');
  assert.ok(framed.text_excerpt.includes('Hugging Face') && framed.text_excerpt.includes('Home'), 'the excerpt still holds all the visible text');
});

test('body_text is the text of <main> when the page has one, and all the text outside the frame when it has no landmark', () => {
  const withMain = page('<body><div>Cookie banner text</div><main><h1>Title</h1><p>Main words.</p><nav>Pager</nav></main><div>After main</div><footer>Foot</footer></body>');
  assert.equal(withMain.body_text, 'Title Main words.');
  assert.equal(page('<body><div role="main"><p>Role main words.</p></div><p>Outside.</p></body>').body_text, 'Role main words.');
  assert.equal(page('<body><main> </main><p>Only outside.</p><footer>Foot</footer></body>').body_text, 'Only outside.', 'an empty <main> leaves the text outside the frame');
  assert.equal(page('<body><div><p>Plain page.</p><div>More text.</div></div></body>').body_text, 'Plain page. More text.');
  assert.equal(page('<body><header><p>Everything in the header.</p></header><footer>Foot</footer></body>').body_text, '', 'the frame is never read, even when nothing is left');
  assert.equal(page(`<body><main><p>${'word '.repeat(12_000)}</p></main><footer>Foot</footer></body>`).body_text.length, 50_000, 'the cap counts content only');
});
