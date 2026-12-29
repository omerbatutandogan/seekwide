// Pages built to be expensive: each limit has a case it stops and a case it leaves alone.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MAX_PARSED_TAGS } from '../../plugin/server/src/extract/dom.js';
import { extractHtml } from '../../plugin/server/src/extract/html.js';
import { extractPage } from '../../plugin/server/src/extract/page.js';
import { MAX_URL_LENGTH, normalizeUrl } from '../../plugin/server/src/util/url.js';
import { assertWithin, cpuMs, cpuNow } from '../helpers/timing.js';
import { makeFetch, makeInput } from './fetch-result.js';

const CONTEXT = { responseUrl: 'https://example.test/', siteHost: 'example.test', includeSubdomains: false };

test('a script of spaces does not make the Next.js data test slow', () => {
  // 200 KB of spaces took about 25 s of CPU with the old pattern.
  const streamed = '<title>T</title><meta name="description" content="D"><link rel="canonical" href="/x">';
  const html = `<html><head></head><body><h1>A</h1><script>${' '.repeat(200_000)}x</script>${streamed}</body></html>`;
  const started = cpuNow();
  const fields = extractHtml(html, CONTEXT);
  assertWithin(cpuNow() - started, 3000, 'a script of 200,000 spaces');
  assert.equal(fields.canonicals[0].streamed, undefined, 'spaces are not a Next.js data script');
});

test('a Next.js data script is still recognized, with or without leading spaces or a parenthesis', () => {
  for (const script of ['self.__next_f.push([1,"a"])', '  (self.__next_f=self.__next_f||[]).push([0])', '\n ( self.__next_f = [])']) {
    const streamed = '<title>T</title><meta name="description" content="D"><link rel="canonical" href="/x">';
    const fields = extractHtml(`<html><head></head><body><h1>A</h1><script>${script}</script>${streamed}</body></html>`, CONTEXT);
    assert.equal(fields.canonicals[0].streamed, true, script);
  }
});

test('deeply nested formatting tags are parsed only up to the tag limit', () => {
  // 5 MiB of nested <b><p> took 8 s to 20 s of CPU and 2.3 GB of memory to parse whole, over 20 times as long as a page
  // of half the limit, which is timed first on the same machine, so the speed of the machine cancels out. Parsed up to
  // the limit it takes about one and a half times as long.
  const unit = '<b><p>';
  const page = (/** @type {number} */ units) => `<html><body>${unit.repeat(units)}<a href="/late">late</a></body></html>`;
  const atHalf = page(MAX_PARSED_TAGS / 4);
  const html = page(Math.ceil((5 * 1024 * 1024) / unit.length));
  const half = cpuMs(() => extractHtml(atHalf, CONTEXT));
  const started = cpuNow();
  const fields = extractHtml(html, CONTEXT);
  assertWithin(cpuNow() - started, 6 * half + 300, `5 MiB of nested formatting tags (${Math.round(half)} ms for half the limit)`);
  assert.deepEqual(fields.links, [], 'a link after the limit is not read');
});

test('a page below the tag limit is read to its end', () => {
  const count = Math.floor(MAX_PARSED_TAGS / 2) - 10;
  const html = `<html><body>${'<i>x</i>'.repeat(count / 2)}<a href="/late">late</a></body></html>`;
  assert.deepEqual(extractHtml(html, CONTEXT).links.map((link) => link.url), ['https://example.test/late']);
});

test('a URL longer than the limit is unusable, one at the limit is kept', () => {
  const longest = `https://example.test/${'a'.repeat(MAX_URL_LENGTH - 'https://example.test/'.length)}`;
  assert.equal(normalizeUrl(longest), longest);
  assert.equal(normalizeUrl(`${longest}b`), null);
  assert.equal(normalizeUrl(`/${'a'.repeat(5 * 1024 * 1024)}`, 'https://example.test/'), null);
});

test('addresses on hosts with thousands of letters outside ASCII cost next to nothing, wherever a page has them', () => {
  // Each of these pages took 2.5 s of CPU or more with its one address, and a page of 5 MB has room for a hundred like the first.
  const host = Array.from({ length: 16_300 }, (_, i) => String.fromCodePoint(0x4e00 + i)).join('');
  const longer = host.repeat(4);
  const pages = {
    link: `<a href="https://${host}/">x</a>`,
    'hidden link': `<div hidden><a href="https://${longer}/">x</a></div>`,
    'hidden share link': `<div hidden><a href="https://www.facebook.com/sharer/sharer.php?u=https://${longer}/">x</a></div>`,
    image: `<img src="http://${longer}/a.jpg">`,
    script: `<script src="http://${longer}/a.js"></script>`,
    base: `<base href="https://${longer}/"><a href="x">x</a>`,
  };
  for (const [name, html] of Object.entries(pages)) {
    const input = makeInput(makeFetch({ html: `<!doctype html><title>T</title>${html}<a href="/ok">ok</a>` }));
    const started = cpuNow();
    const { links, images, mixed_content } = extractPage(input);
    assertWithin(cpuNow() - started, 700, name);
    assert.equal(links.at(-1)?.url, 'https://example.test/ok', name);
    assert.deepEqual([...links.slice(0, -1), ...images].map((item) => item.url).filter((url) => url !== null), name === 'base' ? ['https://example.test/x'] : [], name);
    assert.deepEqual(mixed_content, [], name);
  }
});

test('a <base> longer than any usable URL is ignored, so its page keeps its links and is read quickly', () => {
  const page = (/** @type {number} */ length, /** @type {number} */ links) => makeInput(makeFetch({
    html: `<!doctype html><title>T</title><base href="https://example.test/${'a'.repeat(length - 22)}/"><a href="x">x</a>${'<a href="/y">y</a>'.repeat(links)}`,
  }));
  const urls = (/** @type {number} */ length) => extractPage(page(length, 1)).links.map((link) => link.url);
  assert.deepEqual(urls(MAX_URL_LENGTH), [null, 'https://example.test/y'], 'at the limit it is the base');
  assert.deepEqual(urls(MAX_URL_LENGTH + 1), ['https://example.test/x', 'https://example.test/y']);
  // Each link was resolved against the whole <base>: 9 s of CPU.
  const long = page(4 * 1024 * 1024, 1000);
  assertWithin(cpuMs(() => extractPage(long)), 4500, '1,000 links under a <base> of 4 MB');
});

test('a <base> with a long query or fragment is the base without it, which no relative path needs', () => {
  const urls = (/** @type {string} */ base) => extractPage(makeInput(makeFetch({
    html: `<!doctype html><title>T</title><base href="${base}"><a href="item">x</a><a href="?p=2">x</a><a href="/root">x</a>`,
  }))).links.map((link) => link.url);
  const expected = ['https://example.test/shop/item', 'https://example.test/shop/?p=2', 'https://example.test/root'];
  for (const tail of ['', `?f=${'x'.repeat(2100)}`, `#${'x'.repeat(2100)}`]) assert.deepEqual(urls(`https://example.test/shop/${tail}`), expected, tail.slice(0, 5));
});

test('links that differ in the fragment only do not read the long address of their page again', () => {
  const cost = (/** @type {string} */ query) => {
    const html = `<!doctype html><title>T</title><base href="https://example.test/${query}">${Array.from({ length: 10_000 }, (_, i) => `<a href=#${i}>x</a>`).join('')}`;
    return cpuMs(() => extractPage(makeInput(makeFetch({ html }))));
  };
  // 1,000 parameters, taken apart for each link, took some 10 times what the same links cost on a plain address.
  // The first calls cost more than later ones, so they are not the measure.
  cost('');
  cost('');
  const plain = cost('');
  assertWithin(cost(`?${'a&'.repeat(1000)}`), plain * 3 + 200, '10,000 links to a fragment');
});

test('image preloads are read up to a limit, however few different ones a page repeats', () => {
  const preload = (/** @type {string} */ names) => `<link rel=preload as=image imagesrcset="${names}">`;
  const read = (/** @type {string} */ html) => extractPage(makeInput(makeFetch({ html: `<!doctype html><title>T</title>${html}<img loading=lazy src="/hero.jpg">` })));
  const hero = preload('/hero.jpg');
  const last = (/** @type {string} */ html) => read(html).images.at(-1)?.preloaded;
  assert.equal(last(`${preload('/other.jpg').repeat(999)}${hero}`), true, 'the 1,000th address is read');
  assert.equal(last(`${preload('/other.jpg').repeat(1000)}${hero}`), false);
  // Every address is parsed against a base of 2,000 characters.
  const many = `<base href="https://example.test/${'%c3'.repeat(660)}/">${preload(Array.from({ length: 20 }, (_, i) => `/${i}`).join(', ')).repeat(4000)}`;
  assertWithin(cpuMs(() => read(many)), 3000, '80,000 preloads');
});

test('a <base> with an international host longer than any name in the DNS is ignored, because every link would read that host again', () => {
  const page = (/** @type {string} */ host) => makeInput(makeFetch({
    html: `<!doctype html><title>T</title><base href="https://${host}/"><a href="x">x</a>`,
  }));
  const url = (/** @type {string} */ host) => extractPage(page(host)).links[0].url;
  const host = (/** @type {number} */ length) => `${'a'.repeat(length - 22)}.xn--bcher-kva.example`;
  assert.equal(url(host(253)), `https://${host(253)}/x`, 'at the limit it is the base');
  assert.equal(url(host(254)), 'https://example.test/x');
  assert.equal(url('a'.repeat(300)), `https://${'a'.repeat(300)}/x`, 'a host in plain ASCII costs nothing');
  // 150 letters that stand for six each, 924 characters in ASCII: 4,000 links took 3 s of CPU.
  assert.equal(url('㌖'.repeat(150)), 'https://example.test/x');
});

test('an ordinary page with international addresses and a <base> is read as before', () => {
  const record = extractPage(makeInput(makeFetch({
    html: `<!doctype html><title>T</title><base href="https://bücher.example/regal/"><a href="neu?q=${'ü'.repeat(200)}">x</a><a href="https://例え.テスト/本">x</a>
      <a href="//b%C3%BCcher.example/${'a'.repeat(300)}">x</a><img src="http://bücher.example/${'b'.repeat(300)}.jpg">`,
  })));
  assert.deepEqual(record.links.map((link) => link.url), [
    `https://xn--bcher-kva.example/regal/neu?q=${'%C3%BC'.repeat(200)}`, 'https://xn--r8jz45g.xn--zckzah/%E6%9C%AC', `https://xn--bcher-kva.example/${'a'.repeat(300)}`,
  ]);
  assert.deepEqual(record.images.map((image) => image.url), [`http://xn--bcher-kva.example/${'b'.repeat(300)}.jpg`]);
  assert.equal(record.mixed_content.length, 1);
});

test('links, canonicals and hreflang with huge URLs are kept without the URL', () => {
  const huge = `/${'x'.repeat(1024 * 1024)}`;
  const html = `<html><head><link rel="canonical" href="${huge}"><link rel="alternate" hreflang="de" href="${huge}"></head>
    <body><a href="${huge}">huge</a><a href="/ok">ok</a><img src="${huge}"></body></html>`;
  const fields = extractHtml(html, CONTEXT);
  assert.equal(fields.canonicals[0].url, null);
  assert.equal(fields.hreflang[0].url, null);
  assert.deepEqual(fields.links.map((link) => link.url), [null, 'https://example.test/ok']);
  assert.equal(fields.images[0].url, null);
  assert.ok(JSON.stringify(fields).length < 10_000, 'nothing of the huge URL is stored beyond the clipped href');
});

test('the link, image and hreflang lists of one page hold at most a million characters in all', async () => {
  const { MAX_LIST_CHARS } = await import('../../plugin/server/src/extract/dom.js');
  // 5000 links with 2000-character URLs made one page record of 6 MB.
  const long = `/${'p'.repeat(2000)}`;
  const html = `<html><body>${Array.from({ length: 5000 }, (_, i) => `<a href="${long}${i}">x</a>`).join('')}</body></html>`;
  const fields = extractHtml(html, CONTEXT);
  assert.ok(fields.links.length < 5000);
  assert.ok(JSON.stringify(fields).length < MAX_LIST_CHARS * 1.6, `${JSON.stringify(fields).length} characters`);
  const ordinary = `<html><body>${Array.from({ length: 3000 }, (_, i) => `<a href="/p${i}">Page ${i}</a>`).join('')}</body></html>`;
  assert.equal(extractHtml(ordinary, CONTEXT).links.length, 3000);
});

test('a link keeps at most 20 rel tokens, which count toward the list budget', () => {
  const fields = extractHtml(`<html><body><a href="/a" rel="${'nofollow '.repeat(100_000)}">a</a><a href="/b" rel="nofollow noopener">b</a></body></html>`, CONTEXT);
  assert.equal(fields.links[0].rel.length, 20);
  assert.deepEqual(fields.links[1].rel, ['nofollow', 'noopener']);
});
