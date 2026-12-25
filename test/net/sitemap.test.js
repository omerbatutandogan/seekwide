import assert from 'node:assert/strict';
import { test } from 'node:test';
import zlib from 'node:zlib';

import { loadSitemaps } from '../../plugin/server/src/net/sitemap.js';
import { scanSitemap } from '../../plugin/server/src/net/sitemap-scan.js';
import { startServer } from '../helpers/http-server.js';
import { fakeFetch } from './fake-fetch.js';

const S = 'https://site.test';

/** @param {string[]} locs */
const urlset = (locs) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${locs.map((l) => `<url><loc>${l}</loc></url>`).join('')}</urlset>`;
/** @param {string[]} locs */
const index = (locs) =>
  `<?xml version="1.0"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${locs.map((l) => `<sitemap><loc>${l}</loc></sitemap>`).join('')}</sitemapindex>`;

test('reads a urlset: normalized, de-duplicated page URLs in file order', async () => {
  const { fetch } = fakeFetch({
    [`${S}/sitemap.xml`]: { text: urlset([`${S}/b`, `${S}/a#top`, `${S}/b`, `HTTPS://SITE.TEST/c?utm_source=x`, 'not a url']) },
  });
  const result = await loadSitemaps([`${S}/sitemap.xml`], { fetch });
  assert.equal(result.loaded, true);
  assert.deepEqual(result.urls, [`${S}/b`, `${S}/a`, `${S}/c`]);
  assert.deepEqual(result.files, [{ url: `${S}/sitemap.xml`, status: 200, type: 'urlset', count: 5, error: null }]);
  assert.equal(result.truncated, false);
});

test('follows sitemap indexes breadth-first', async () => {
  const { fetch, calls } = fakeFetch({
    [`${S}/index.xml`]: { text: index([`${S}/nested-index.xml`, `${S}/pages.xml`]) },
    [`${S}/extra.xml`]: { text: urlset([`${S}/extra`]) },
    [`${S}/nested-index.xml`]: { text: index([`${S}/deep.xml`]) },
    [`${S}/pages.xml`]: { text: urlset([`${S}/p1`, `${S}/p2`]) },
    [`${S}/deep.xml`]: { text: urlset([`${S}/deep`, `${S}/p1`]) },
  });
  const result = await loadSitemaps([`${S}/index.xml`, `${S}/extra.xml`], { fetch });
  assert.deepEqual(calls.map((c) => c.url), [`${S}/index.xml`, `${S}/extra.xml`, `${S}/nested-index.xml`, `${S}/pages.xml`, `${S}/deep.xml`]);
  assert.deepEqual(result.urls, [`${S}/extra`, `${S}/p1`, `${S}/p2`, `${S}/deep`]);
  assert.deepEqual(result.files.map((f) => [f.type, f.count]), [['index', 2], ['urlset', 1], ['index', 1], ['urlset', 2], ['urlset', 2]]);
  assert.equal(result.truncated, false);
});

test('maxFiles stops reading and marks the result truncated', async () => {
  const { fetch, calls } = fakeFetch({
    [`${S}/index.xml`]: { text: index([`${S}/1.xml`, `${S}/2.xml`, `${S}/3.xml`]) },
    [`${S}/1.xml`]: { text: urlset([`${S}/one`]) },
    [`${S}/2.xml`]: { text: urlset([`${S}/two`]) },
  });
  const result = await loadSitemaps([`${S}/index.xml`], { fetch, maxFiles: 3 });
  assert.equal(calls.length, 3);
  assert.equal(result.files.length, 3);
  assert.deepEqual(result.urls, [`${S}/one`, `${S}/two`]);
  assert.equal(result.truncated, true);
});

test('maxUrls caps the URL list and marks the result truncated', async () => {
  const { fetch } = fakeFetch({ [`${S}/s.xml`]: { text: urlset([`${S}/1`, `${S}/2`, `${S}/3`]) } });
  const cut = await loadSitemaps([`${S}/s.xml`], { fetch, maxUrls: 2 });
  assert.deepEqual(cut.urls, [`${S}/1`, `${S}/2`]);
  assert.equal(cut.truncated, true);
  const exact = await loadSitemaps([`${S}/s.xml`], { fetch, maxUrls: 3 });
  assert.equal(exact.truncated, false);
});

test('reads gzip-compressed sitemaps by their magic bytes', async () => {
  const { fetch } = fakeFetch({ [`${S}/s.xml.gz`]: { body: zlib.gzipSync(urlset([`${S}/zipped`])) } });
  const result = await loadSitemaps([`${S}/s.xml.gz`], { fetch });
  assert.deepEqual(result.urls, [`${S}/zipped`]);
  assert.equal(result.files[0].type, 'urlset');
});

test('broken gzip data is invalid', async () => {
  const { fetch } = fakeFetch({ [`${S}/s.xml.gz`]: { body: Buffer.from([0x1f, 0x8b, 1, 2, 3, 4]) } });
  const result = await loadSitemaps([`${S}/s.xml.gz`], { fetch });
  assert.equal(result.files[0].type, 'invalid');
  assert.match(String(result.files[0].error), /gzip/);
});

test('handles comments, CDATA, entities and namespace prefixes; ignores image:loc', async () => {
  const xml = `<?xml version="1.0"?>
<!-- a comment with <loc>https://site.test/commented</loc> -->
<!DOCTYPE urlset>
<sm:urlset xmlns:sm="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
  <sm:url>
    <sm:loc>https://site.test/a?x=1&amp;y=2</sm:loc>
    <image:image><image:loc>https://site.test/photo.jpg</image:loc></image:image>
  </sm:url>
  <sm:url><sm:loc><![CDATA[https://site.test/b?x=1&y=2]]></sm:loc></sm:url>
  <sm:url><sm:loc>  https://site.test/&#99;&#x64;  </sm:loc><sm:lastmod>2026-01-01</sm:lastmod></sm:url>
  <sm:url><loc>https://site.test/wrong-prefix</loc></sm:url>
</sm:urlset>`;
  const { fetch } = fakeFetch({ [`${S}/s.xml`]: { text: xml } });
  const result = await loadSitemaps([`${S}/s.xml`], { fetch });
  assert.deepEqual(result.urls, [`${S}/a?x=1&y=2`, `${S}/b?x=1&y=2`, `${S}/cd`]);
  assert.equal(result.files[0].count, 3);
});

test('unrecognized or malformed content is invalid with a short error', async () => {
  const cases = {
    html: '<!doctype html><html><body>Hello</body></html>',
    text: 'https://site.test/a\nhttps://site.test/b\n',
    rss1: '<?xml version="1.0"?><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/"><item><link>https://site.test/a</link></item></rdf:RDF>',
    mismatched: '<urlset><url><loc>https://site.test/a</url></loc></urlset>',
    unclosed: '<urlset><url><loc>https://site.test/a</loc></url>',
    comment: '<urlset><!-- never ends',
    empty: '',
  };
  for (const [name, text] of Object.entries(cases)) {
    const { fetch } = fakeFetch({ [`${S}/s.xml`]: { text } });
    const result = await loadSitemaps([`${S}/s.xml`], { fetch });
    assert.equal(result.files[0].type, 'invalid', name);
    assert.equal(typeof result.files[0].error, 'string', name);
    assert.ok(String(result.files[0].error).length < 120, name);
    assert.deepEqual(result.urls, [], name);
  }
});

/** What a sitemap file gives. @param {string} text @param {{url?: string, truncated?: boolean, probe?: boolean}} [options] */
async function read(text, { url = `${S}/s.xml`, truncated = false, probe = false } = {}) {
  const summary = await loadSitemaps([url], { fetch: fakeFetch({ [url]: { text, truncated } }).fetch, probe, siteHost: 'site.test' });
  return { ...summary, file: summary.files[0] };
}

test('a download cut before the root element is no sitemap', async () => {
  for (const [text, part] of [['<!-- the licence', 'comment'], ['<?xml version="1.0"', 'declaration'], ['<urlset', 'tag']]) {
    const { file } = await read(text, { truncated: true });
    assert.deepEqual([file.type, file.error], ['invalid', `not a valid XML sitemap: unterminated ${part}`]);
    assert.deepEqual((await read(text, { truncated: true, probe: true })).files, [], 'nor is a guess');
  }
});

/** An RSS 2.0 feed as a blog writes it, with links of its own. @param {string} items */
const rss = (items) => `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:g="http://base.google.com/ns/1.0"><channel>
  <title>Tea &amp; cake</title><link>${S}/</link><atom:link href="${S}/feed/" rel="self" type="application/rss+xml"/>
  <image><url>${S}/logo.png</url><link>${S}/about</link></image>
  ${items}
</channel></rss>`;
/** An Atom 1.0 feed with links of its own. @param {string} entries */
const atom = (entries) => `<?xml version="1.0"?>
<feed xmlns="http://www.w3.org/2005/Atom"><title>Tea</title><link href="${S}/"/><link rel="self" href="${S}/feed.atom"/>${entries}</feed>`;

test('an RSS 2.0 or Atom 1.0 feed is a sitemap of the pages its entries link to', async () => {
  const P = `${S}/p`;
  /** @type {[string, string, string[], number?][]} the file, its addresses for the crawl, and how many it lists when that differs */
  const feeds = [
    ['an RSS item', rss(`<item><title>T</title><link>${P}?utm_source=rss</link><guid isPermaLink="false">${S}/?p=7</guid><description><![CDATA[Tea & <b>cake</b>]]></description></item>`), [P]],
    ['an RSS link in CDATA', rss(`<item><link><![CDATA[${P}?a=1&b=2]]></link></item>`), [`${P}?a=1&b=2`]],
    ['a > in an RSS enclosure', rss(`<item><enclosure url="${S}/a.mp3" title="one > two" length="9" type="audio/mpeg"/><link>${P}</link></item>`), [P]],
    ['a product feed, with its addresses in g:link', rss(`<item><g:link>${P}</g:link></item>`), []],
    ['the other links of an Atom entry', atom(`<entry><link rel="replies" href="${S}/r"/><link rel="edit" href="${S}/e"/><link rel="alternate" type="text/html" href="${P}"/><link rel="alternate" type="application/json" href="${P}.json"/></entry>`), [P]],
    ['the media types of a web page', atom(`<entry><link type="application/xhtml+xml" href="${P}/1"/><link type=" Text/HTML; charset=utf-8" href="${P}/2"/></entry>`), [`${P}/1`, `${P}/2`]],
    ['an Atom link in two languages', atom(`<entry><link hreflang="en" href="${P}"/><link hreflang="de" href="${S}/de/p"/></entry>`), [P, `${S}/de/p`]],
    ['an Atom link in single quotes with a closing tag', atom(`<entry><link href=' ${P}?a=1&amp;b=2 '></link></entry>`), [`${P}?a=1&b=2`]],
    ['a namespace prefix', `<a:feed xmlns:a="http://www.w3.org/2005/Atom"><a:entry><a:link href="${P}"/><link href="${S}/no"/></a:entry></a:feed>`, [P]],
    ['what looks like an attribute in the text of another', atom(`<entry><link title="x href='${S}/no'" href="${P}"/></entry>`), [P]],
    ['a > in Atom attributes', atom(`<entry><category term="Home > Garden"/><link title='A > "B"' href="${P}"/></entry>`), [P]],
    ['the link of the feed a post was taken from', atom(`<entry><source><link href="${S}/other"/></source></entry>`), []],
    ['links without an address', atom('<entry><link rel="alternate"/><link href=""/></entry>'), []],
    ['a post with its nested HTML', atom(`<entry><content type="xhtml">${'<div>'.repeat(20)}<a href="${S}/no">x</a>${'</div>'.repeat(20)}</content><link href="${P}"/></entry>`), [P]],
    ['an address relative to xml:base, which is not resolved', `<feed xmlns="http://www.w3.org/2005/Atom" xml:base="${S}/blog/"><entry><link href="post-1"/></entry></feed>`, [], 1],
  ];
  for (const [what, text, urls, count = urls.length] of feeds) {
    const result = await read(text);
    assert.deepEqual([result.file.type, result.file.error, result.file.count, result.urls], ['urlset', null, count, urls], what);
  }
  const guess = await read(rss(`<item><link>${P}</link></item>`), { url: `${S}/sitemap.xml`, probe: true });
  assert.deepEqual([guess.loaded, guess.file.type, guess.urls], [true, 'urlset', [P]], 'a feed at /sitemap.xml');
});

const PAGE = `<loc>${S}/a</loc>`;
/** A urlset with one page and what else its entry holds. @param {string} more */
const withPage = (more) => `<urlset xmlns:image="i" xmlns:x="h"><url>${PAGE}${more}</url></urlset>`;

test('an & that XML does not allow makes the file invalid, and its addresses are still used', async () => {
  /** @type {[string, string, number, string][]} the file, the line of the & and the address */
  const files = [
    ['in an address', urlset([`${S}/a?x=1&y=2`]), 2, `${S}/a?x=1&y=2`],
    ['in the address of an image', withPage('<image:image><image:loc>https://cdn.test/i?w=1&h=2</image:loc></image:image>'), 1, `${S}/a`],
    ['in an attribute', withPage(`<x:link rel="alternate" hreflang="de" href="${S}/de?a=1&b=2"/>`), 1, `${S}/a`],
    ['a name that only HTML knows', withPage('\n<image:title>Caf&eacute;</image:title>'), 2, `${S}/a`],
    ['a name in capitals', urlset([`${S}/a?x=1&AMP;y=2`]), 2, `${S}/a?x=1&AMP;y=2`],
    ['after one in a comment and one in CDATA', `<urlset>\n<!-- a & b -->\n<url><loc><![CDATA[${S}/a?x=1&y=2]]></loc>\n<lastmod>&</lastmod></url></urlset>`, 4, `${S}/a?x=1&y=2`],
  ];
  for (const [what, text, line, url] of files) {
    const { file, urls, truncated } = await read(text);
    assert.deepEqual([file.type, file.error, file.count, urls, truncated], ['invalid', `not a valid XML sitemap: line ${line} has a bare & or an entity XML does not know`, 1, [url], false], what);
  }
  const cut = await read(`<urlset><url><loc>${S}/a?x=1&y=2</loc></url><url><loc>${S}/b`, { truncated: true });
  assert.deepEqual([cut.file.type, cut.urls, cut.truncated], ['invalid', [`${S}/a?x=1&y=2`], true], 'a file that was cut as well');
  assert.match(String(cut.file.error), /line 1 has a bare &/);
});

test('an & that XML allows leaves the file valid', async () => {
  const files = {
    'in CDATA': urlset([`<![CDATA[${S}/a?x=1&y=2]]>`]),
    'as a number': urlset([`${S}/a?x=1&#38;y=2&#x26;z=3`]),
    'escaped twice': urlset([`${S}/a?x=1&amp;amp;y=2`]),
    'the other four names': withPage('<image:title>&lt;&gt;&quot;&apos;</image:title>'),
    'in an instruction and a comment': `<?xml-stylesheet href="/s.xsl?a=1&b=2"?><!-- a & b -->${urlset([`${S}/a`]).replace(/^<\?xml.*\n/, '')}`,
  };
  for (const [what, text] of Object.entries(files)) {
    const { file, urls } = await read(text);
    assert.deepEqual([file.type, file.error, urls.length], ['urlset', null, 1], what);
  }
  const text = await read(`${S}/a?x=1&y=2\n`, { url: `${S}/pages.txt` });
  assert.deepEqual([text.file.type, text.urls], ['urlset', [`${S}/a?x=1&y=2`]], 'a text sitemap is not XML');
  for (const end of ['?x=1&am', '"><x:link href="?x=1&am']) {
    const cut = await read(`${withPage('').replace('</url></urlset>', '')}</url><url><loc>${S}/b${end}`, { truncated: true });
    assert.deepEqual([cut.file.type, cut.file.error, cut.urls], ['urlset', 'file larger than the download limit; only the first part was read', [`${S}/a`]], 'a download cut inside a reference');
  }
});

test('an index with a bare & is invalid and still leads to its files', async () => {
  const { fetch } = fakeFetch({ [`${S}/s.xml`]: { text: index([`${S}/map.php?part=1&lang=2`]) }, [`${S}/map.php?part=1&lang=2`]: { text: urlset([`${S}/a`]) } });
  const result = await loadSitemaps([`${S}/s.xml`], { fetch });
  assert.deepEqual(result.files.map(({ type, count }) => [type, count]), [['invalid', 1], ['urlset', 1]]);
  assert.deepEqual(result.urls, [`${S}/a`]);
});

test('a /sitemap.xml guess with a bare & is a file with an error, not a missing sitemap', async () => {
  const result = await read(urlset([`${S}/a?x=1&y=2`]), { url: `${S}/sitemap.xml`, probe: true });
  assert.deepEqual([result.loaded, result.files.length, result.file.type, result.urls], [true, 1, 'invalid', [`${S}/a?x=1&y=2`]]);
});

test('a > in a quoted attribute does not end the tag, and a quote that is never closed leaves it open', async () => {
  const { file, urls } = await read(withPage('<x:link title="a > b" href=\'z\'/><x:meta note=\'"\' name="it\'s > that"></x:meta>'));
  assert.deepEqual([file.type, file.error, urls], ['urlset', null, [`${S}/a`]]);
  const open = `<urlset><url>${PAGE}</url><url><x:link title="a > b/><loc>${S}/b</loc></url></urlset>`;
  assert.equal((await read(open)).file.error, 'not a valid XML sitemap: unterminated tag');
  const cut = await read(open, { truncated: true });
  assert.deepEqual([cut.file.type, cut.urls], ['urlset', [`${S}/a`]], 'a download may be cut inside a value');
});

test('a non-200 answer or a network error is unreachable', async () => {
  const { fetch } = fakeFetch({
    [`${S}/500.xml`]: { status: 500, text: 'oops' },
    [`${S}/301.xml`]: { status: 301, text: '' },
    [`${S}/err.xml`]: { status: 0, error: { code: 'timeout', message: 'too slow' } },
  });
  const result = await loadSitemaps([`${S}/500.xml`, `${S}/301.xml`, `${S}/err.xml`, `${S}/404.xml`], { fetch });
  assert.deepEqual(result.files.map((f) => [f.type, f.status]), [['unreachable', 500], ['unreachable', 301], ['unreachable', 0], ['unreachable', 404]]);
  assert.match(String(result.files[2].error), /timeout/);
});

test('a /sitemap.xml guess that is not a 200 sitemap gives no files at all', async () => {
  /** @type {Record<string, any>} */
  const answers = {
    404: { status: 404, text: 'none' },
    410: { status: 410, text: 'gone' },
    500: { status: 500, text: 'oops' },
    html: { status: 200, headers: { 'content-type': 'text/html' }, text: '<!doctype html><html><body>Home</body></html>' },
    error: { status: 0, error: { code: 'timeout', message: 'slow' } },
  };
  for (const [name, answer] of Object.entries(answers)) {
    const { fetch } = fakeFetch({ [`${S}/sitemap.xml`]: answer });
    const result = await loadSitemaps([`${S}/sitemap.xml`], { fetch, probe: true, siteHost: 'site.test' });
    assert.deepEqual(result, { loaded: true, files: [], urls: [], truncated: false }, name);
  }
});

test('a /sitemap.xml guess the site refuses (401, 403, 429) was not read: it is not a missing sitemap', async () => {
  // Regression: a server that answered 403 to every request of the crawler, robots.txt included, was reported as having
  // no sitemap, though the refusal says nothing about whether /sitemap.xml exists.
  for (const status of [401, 403, 429]) {
    const { fetch } = fakeFetch({ [`${S}/sitemap.xml`]: { status, text: 'Forbidden' } });
    const result = await loadSitemaps([`${S}/sitemap.xml`], { fetch, probe: true, siteHost: 'site.test' });
    assert.deepEqual(result, {
      loaded: false,
      files: [{ url: `${S}/sitemap.xml`, status, type: 'unreachable', count: 0, error: `HTTP status ${status}` }],
      urls: [],
      truncated: false,
    }, String(status));
  }
  const listed = await loadSitemaps([`${S}/sitemap.xml`], { fetch: fakeFetch({ [`${S}/sitemap.xml`]: { status: 403, text: 'Forbidden' } }).fetch, siteHost: 'site.test' });
  assert.equal(listed.loaded, true, 'a listed sitemap that is refused stays a file of a loaded summary');
});

test('a /sitemap.xml guess that redirects to the home page gives no files', async () => {
  const { fetch } = fakeFetch({
    [`${S}/sitemap.xml`]: { status: 301, headers: { location: '/' } },
    [`${S}/`]: { status: 200, headers: { 'content-type': 'text/html' }, text: '<html><body>Home</body></html>' },
  });
  const result = await loadSitemaps([`${S}/sitemap.xml`], { fetch, probe: true, siteHost: 'site.test' });
  assert.deepEqual(result, { loaded: true, files: [], urls: [], truncated: false });
});

test('a /sitemap.xml guess that answers 200 with a sitemap counts as a file', async () => {
  const { fetch } = fakeFetch({ [`${S}/sitemap.xml`]: { text: urlset([`${S}/a`]) } });
  const result = await loadSitemaps([`${S}/sitemap.xml`], { fetch, probe: true, siteHost: 'site.test' });
  assert.equal(result.files.length, 1);
  assert.deepEqual(result.urls, [`${S}/a`]);
});

test('a listed sitemap that is not a 200 is still reported as unreachable', async () => {
  const notProbe = await loadSitemaps([`${S}/missing.xml`], { fetch: fakeFetch({}).fetch });
  assert.equal(notProbe.files[0].type, 'unreachable');
  assert.equal(notProbe.files[0].status, 404);
  assert.equal(notProbe.loaded, true);
});

test('a sitemap on another host is listed as external and never requested', async () => {
  const { fetch, calls } = fakeFetch({ [`${S}/s.xml`]: { text: urlset([`${S}/a`]) } });
  const result = await loadSitemaps(['https://cdn.other.test/s.xml', `${S}/s.xml`], { fetch, siteHost: 'site.test' });
  assert.deepEqual(result.files[0], { url: 'https://cdn.other.test/s.xml', status: 0, type: 'external', count: 0, error: 'On another host; not read' });
  assert.equal(result.files[1].type, 'urlset');
  assert.deepEqual(calls.map((c) => c.url), [`${S}/s.xml`]);
});

test('index children on another host are external; on-site children are read', async () => {
  const { fetch, calls } = fakeFetch({
    [`${S}/index.xml`]: { text: index(['https://other.test/a.xml', `${S}/b.xml`]) },
    [`${S}/b.xml`]: { text: urlset([`${S}/b`]) },
  });
  const result = await loadSitemaps([`${S}/index.xml`], { fetch, siteHost: 'site.test' });
  assert.deepEqual(result.files.map((f) => [f.url, f.type]), [[`${S}/index.xml`, 'index'], ['https://other.test/a.xml', 'external'], [`${S}/b.xml`, 'urlset']]);
  assert.equal(calls.some((c) => c.url.startsWith('https://other.test')), false);
});

test('a sitemap that redirects off the site is external and the target is not requested', async () => {
  const { fetch, calls } = fakeFetch({ [`${S}/s.xml`]: { status: 302, headers: { location: 'https://other.test/s.xml' } } });
  const result = await loadSitemaps([`${S}/s.xml`], { fetch, siteHost: 'site.test' });
  assert.deepEqual(result.files, [{ url: `${S}/s.xml`, status: 0, type: 'external', count: 0, error: 'On another host; not read' }]);
  assert.deepEqual(calls.map((c) => c.url), [`${S}/s.xml`]);
});

test('on-site redirects are followed hop by hop, each a separate request without automatic redirects', async () => {
  const { fetch, calls } = fakeFetch({
    [`${S}/s.xml`]: { status: 301, headers: { location: '/new.xml' } },
    [`${S}/new.xml`]: { text: urlset([`${S}/a`]) },
  });
  const result = await loadSitemaps([`${S}/s.xml`], { fetch, siteHost: 'site.test' });
  assert.deepEqual(result.urls, [`${S}/a`]);
  assert.deepEqual(result.files.map((f) => [f.url, f.type]), [[`${S}/s.xml`, 'urlset']]);
  assert.deepEqual(calls.map((c) => [c.url, c.options.maxRedirects]), [[`${S}/s.xml`, 0], [`${S}/new.xml`, 0]]);
});

test('a sitemap redirect loop is unreachable', async () => {
  const { fetch } = fakeFetch({
    [`${S}/a.xml`]: { status: 301, headers: { location: '/b.xml' } },
    [`${S}/b.xml`]: { status: 301, headers: { location: '/a.xml' } },
  });
  const result = await loadSitemaps([`${S}/a.xml`], { fetch, siteHost: 'site.test' });
  assert.equal(result.files[0].type, 'unreachable');
  assert.match(String(result.files[0].error), /redirect_loop/);
});

test('a body cut at the download limit keeps the URLs read so far and is marked truncated', async () => {
  const full = urlset([`${S}/a`, `${S}/b`]);
  const cutAt = full.indexOf('<url><loc>https://site.test/b');
  const { fetch } = fakeFetch({ [`${S}/s.xml`]: { text: full.slice(0, cutAt + 12), truncated: true } });
  const result = await loadSitemaps([`${S}/s.xml`], { fetch });
  assert.deepEqual(result.urls, [`${S}/a`]);
  assert.equal(result.files[0].type, 'urlset');
  assert.equal(result.truncated, true);
});

test('invalid arguments throw TypeError', async () => {
  await assert.rejects(loadSitemaps(/** @type {any} */ ('x')), TypeError);
  await assert.rejects(loadSitemaps([], { maxFiles: 0 }), TypeError);
  await assert.rejects(loadSitemaps([], { maxUrls: 1.5 }), TypeError);
});

test('scanSitemap reports the document type and locs', () => {
  assert.deepEqual(scanSitemap(index(['https://x.test/1.xml'])), { type: 'index', locs: ['https://x.test/1.xml'], error: null });
  assert.equal(scanSitemap('<feed></feed>').type, 'urlset');
});

test('works end to end with safeFetch against a local server', async () => {
  const server = await startServer({
    '/sitemap.xml': { headers: { 'content-type': 'application/xml' }, body: '<sitemapindex><sitemap><loc>{origin}/pages.xml.gz</loc></sitemap></sitemapindex>' },
    '/pages.xml.gz': (_req, res, { origin }) => {
      res.writeHead(200, { 'content-type': 'application/gzip' });
      res.end(zlib.gzipSync(urlset([`${origin}/one`, `${origin}/two`])));
    },
  });
  try {
    const result = await loadSitemaps([`${server.origin}/sitemap.xml`], { fetchOptions: { allowLoopback: true } });
    assert.deepEqual(result.urls, [`${server.origin}/one`, `${server.origin}/two`]);
    assert.equal(server.requests[0].headers.accept, 'application/xml,text/xml;q=0.9,*/*;q=0.5');
  } finally {
    await server.close();
  }
});

const DISALLOWED = { status: 0, type: 'disallowed', count: 0, error: 'robots.txt does not allow this request or could not be read; not read' };
/** @param {string} prefix */
const allowAllBut = (prefix) => (/** @type {string} */ url) => !url.startsWith(prefix);

test('a listed file that isAllowed refuses is not requested and does not count toward maxFiles', async () => {
  const { fetch, calls } = fakeFetch({ [`${S}/ok.xml`]: { text: urlset([`${S}/a`]) } });
  const result = await loadSitemaps([`${S}/private/s.xml`, `${S}/ok.xml`], { fetch, siteHost: 'site.test', maxFiles: 1, isAllowed: allowAllBut(`${S}/private`) });
  assert.deepEqual(result.files, [{ url: `${S}/private/s.xml`, ...DISALLOWED }, { url: `${S}/ok.xml`, status: 200, type: 'urlset', count: 1, error: null }]);
  assert.deepEqual(result.urls, [`${S}/a`]);
  assert.equal(result.truncated, false);
  assert.deepEqual(calls.map((c) => c.url), [`${S}/ok.xml`]);
});

test('isAllowed is asked for index children and may answer with a promise', async () => {
  const { fetch, calls } = fakeFetch({
    [`${S}/index.xml`]: { text: index([`${S}/private/a.xml`, `${S}/b.xml`]) },
    [`${S}/b.xml`]: { text: urlset([`${S}/b`]) },
  });
  /** @type {string[]} */
  const asked = [];
  const isAllowed = async (/** @type {string} */ url) => {
    asked.push(url);
    return !url.includes('/private/');
  };
  const result = await loadSitemaps([`${S}/index.xml`], { fetch, siteHost: 'site.test', isAllowed });
  assert.deepEqual(result.files.map((f) => [f.url, f.type]), [[`${S}/index.xml`, 'index'], [`${S}/private/a.xml`, 'disallowed'], [`${S}/b.xml`, 'urlset']]);
  assert.deepEqual(asked, [`${S}/index.xml`, `${S}/private/a.xml`, `${S}/b.xml`]);
  assert.equal(calls.some((c) => c.url.includes('/private/')), false);
});

test('a redirect to a disallowed URL gives a disallowed file, and the hop is not requested', async () => {
  const { fetch, calls } = fakeFetch({ [`${S}/s.xml`]: { status: 301, headers: { location: '/private/s.xml' } } });
  const result = await loadSitemaps([`${S}/s.xml`], { fetch, siteHost: 'site.test', isAllowed: allowAllBut(`${S}/private`) });
  assert.deepEqual(result.files, [{ url: `${S}/s.xml`, ...DISALLOWED }]);
  assert.deepEqual(calls.map((c) => c.url), [`${S}/s.xml`]);
});

test('a guess that isAllowed refuses is not requested and the sitemaps count as not looked for', async () => {
  const { fetch, calls } = fakeFetch({ [`${S}/sitemap.xml`]: { text: urlset([`${S}/a`]) } });
  const refused = await loadSitemaps([`${S}/sitemap.xml`], { fetch, probe: true, siteHost: 'site.test', isAllowed: () => false });
  assert.deepEqual(refused, { loaded: false, files: [{ url: `${S}/sitemap.xml`, ...DISALLOWED }], urls: [], truncated: false });
  assert.equal(calls.length, 0);

  const allowed = await loadSitemaps([`${S}/sitemap.xml`], { fetch, probe: true, siteHost: 'site.test', isAllowed: () => true });
  assert.equal(allowed.loaded, true);
  assert.deepEqual(allowed.urls, [`${S}/a`]);
});

test('a guess whose redirect leads to a refused URL counts as not looked for, with one disallowed file', async () => {
  const { fetch, calls } = fakeFetch({ [`${S}/sitemap.xml`]: { status: 301, headers: { location: '/private/map.xml' } } });
  const result = await loadSitemaps([`${S}/sitemap.xml`], { fetch, probe: true, siteHost: 'site.test', isAllowed: allowAllBut(`${S}/private`) });
  assert.deepEqual(result, { loaded: false, files: [{ url: `${S}/sitemap.xml`, ...DISALLOWED }], urls: [], truncated: false });
  assert.deepEqual(calls.map((c) => c.url), [`${S}/sitemap.xml`], 'the refused target is not requested');
});

test('a guess that redirects to another host counts as not looked for, with one external file', async () => {
  const { fetch, calls } = fakeFetch({ [`${S}/sitemap.xml`]: { status: 301, headers: { location: 'https://other.test/sitemap.xml' } } });
  const result = await loadSitemaps([`${S}/sitemap.xml`], { fetch, probe: true, siteHost: 'site.test' });
  assert.deepEqual(result, {
    loaded: false,
    files: [{ url: `${S}/sitemap.xml`, status: 0, type: 'external', count: 0, error: 'On another host; not read' }],
    urls: [],
    truncated: false,
  });
  assert.deepEqual(calls.map((c) => c.url), [`${S}/sitemap.xml`], 'the other host is not requested');
});

test('a guess that answers 404 was looked for and means there are no files', async () => {
  const { fetch } = fakeFetch({ [`${S}/sitemap.xml`]: { status: 404 } });
  const result = await loadSitemaps([`${S}/sitemap.xml`], { fetch, probe: true, siteHost: 'site.test' });
  assert.deepEqual(result, { loaded: true, files: [], urls: [], truncated: false });
});

test('a guess whose redirect leads to an allowed sitemap is read', async () => {
  const { fetch } = fakeFetch({
    [`${S}/sitemap.xml`]: { status: 301, headers: { location: '/maps/map.xml' } },
    [`${S}/maps/map.xml`]: { text: urlset([`${S}/a`]) },
  });
  const result = await loadSitemaps([`${S}/sitemap.xml`], { fetch, probe: true, siteHost: 'site.test', isAllowed: allowAllBut(`${S}/private`) });
  assert.equal(result.loaded, true);
  assert.deepEqual(result.urls, [`${S}/a`]);
});

test('a listed file whose redirect is refused was requested, so it counts toward maxFiles', async () => {
  const { fetch, calls } = fakeFetch({
    [`${S}/a.xml`]: { status: 301, headers: { location: '/private/a.xml' } },
    [`${S}/b.xml`]: { text: urlset([`${S}/b`]) },
  });
  const result = await loadSitemaps([`${S}/a.xml`, `${S}/b.xml`], { fetch, siteHost: 'site.test', maxFiles: 1, isAllowed: allowAllBut(`${S}/private`) });
  assert.deepEqual(result.files, [{ url: `${S}/a.xml`, ...DISALLOWED }]);
  assert.equal(result.truncated, true);
  assert.deepEqual(calls.map((c) => c.url), [`${S}/a.xml`]);
});

test('reads a listed .txt text sitemap, ignores blank lines, normalizes and deduplicates', async () => {
  const { fetch } = fakeFetch({
    [`${S}/sitemap.txt`]: { text: `\n${S}/a\n\n${S}/a\n${S}/b/\n` },
  });
  const result = await loadSitemaps([`${S}/sitemap.txt`], { fetch });
  assert.equal(result.files[0].type, 'urlset');
  assert.equal(result.files[0].error, null);
  assert.deepEqual(result.urls, [`${S}/a`, `${S}/b/`]);
});

test('a .txt sitemap with a non-URL line is invalid and names only the line number', async () => {
  const secretToken = 'not-a-url-secret-value';
  const { fetch } = fakeFetch({
    [`${S}/sitemap.txt`]: { text: `${S}/ok\n${secretToken}\n` },
  });
  const result = await loadSitemaps([`${S}/sitemap.txt`], { fetch });
  assert.equal(result.files[0].type, 'invalid');
  assert.match(result.files[0].error ?? '', /line 2/);
  assert.equal((result.files[0].error ?? '').includes(secretToken), false);
});

test('reads a .txt sitemap listed inside a sitemap index', async () => {
  const { fetch } = fakeFetch({
    [`${S}/index.xml`]: { text: `<?xml version="1.0"?><sitemapindex><sitemap><loc>${S}/pages.txt</loc></sitemap></sitemapindex>` },
    [`${S}/pages.txt`]: { text: `${S}/one\n${S}/two\n` },
  });
  const result = await loadSitemaps([`${S}/index.xml`], { fetch });
  assert.equal(result.files.length, 2);
  assert.equal(result.files[1].type, 'urlset');
  assert.deepEqual(result.urls, [`${S}/one`, `${S}/two`]);
});

test('plain text served without a .txt path remains invalid', async () => {
  const { fetch } = fakeFetch({
    [`${S}/sitemap.list`]: { text: `${S}/one\n` },
  });
  const result = await loadSitemaps([`${S}/sitemap.list`], { fetch });
  assert.equal(result.files[0].type, 'invalid');
});

test('the /sitemap.xml guess stays XML only, so a text answer there is no sitemap', async () => {
  const { fetch } = fakeFetch({
    [`${S}/sitemap.xml`]: { text: `${S}/one\n${S}/two\n` },
  });
  const result = await loadSitemaps([`${S}/sitemap.xml`], { fetch, probe: true, siteHost: 'site.test' });
  assert.deepEqual(result.files, []);
  assert.deepEqual(result.urls, []);
});

test('a text sitemap line too long to be a URL is dropped, and the file stays a sitemap', async () => {
  const { fetch } = fakeFetch({
    [`${S}/sitemap.txt`]: { text: `${S}/${'x'.repeat(20 * 1024)}\n${S}/ok\n` },
  });
  const result = await loadSitemaps([`${S}/sitemap.txt`], { fetch });
  assert.equal(result.files[0].type, 'urlset');
  assert.deepEqual(result.urls, [`${S}/ok`]);
});
