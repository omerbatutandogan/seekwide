import assert from 'node:assert/strict';
import { test } from 'node:test';
import { domainToUnicode } from 'node:url';

import {
  hostKey,
  isInternalUrl,
  looksLikeHtmlUrl,
  normalizeUrl,
  originOf,
  parseUrl,
  templateSignature,
} from '../../plugin/server/src/util/url.js';
import { assertWithin, cpuMs } from '../helpers/timing.js';

test('normalizeUrl resolves relative URLs against a base', () => {
  assert.equal(normalizeUrl('/about', 'https://example.com/blog/post'), 'https://example.com/about');
  assert.equal(normalizeUrl('../x', 'https://example.com/a/b/c'), 'https://example.com/a/x');
});

test('normalizeUrl lower-cases the host, drops default ports, fragments and credentials', () => {
  assert.equal(normalizeUrl('HTTPS://User:Pw@Example.COM:443/Path#section'), 'https://example.com/Path');
  assert.equal(normalizeUrl('http://example.com:80'), 'http://example.com/');
  assert.equal(normalizeUrl('http://example.com:8080/'), 'http://example.com:8080/');
});

test('normalizeUrl keeps path case and trailing slashes, which are real differences', () => {
  assert.equal(normalizeUrl('https://example.com/Page'), 'https://example.com/Page');
  assert.notEqual(normalizeUrl('https://example.com/page'), normalizeUrl('https://example.com/page/'));
});

test('normalizeUrl removes tracking parameters and keeps the others in order', () => {
  assert.equal(
    normalizeUrl('https://example.com/p?b=2&utm_source=x&a=1&gclid=abc&UTM_Campaign=y'),
    'https://example.com/p?b=2&a=1',
  );
  assert.equal(normalizeUrl('https://example.com/p?utm_medium=email'), 'https://example.com/p');
  assert.equal(normalizeUrl('https://example.com/p?'), 'https://example.com/p');
});

test('normalizeUrl leaves the encoding of kept parameters untouched', () => {
  assert.equal(
    normalizeUrl('https://example.com/s?q=a%20b&fbclid=1&x=c+d'),
    'https://example.com/s?q=a%20b&x=c+d',
  );
});

test('normalizeUrl rejects everything that is not an http(s) URL', () => {
  for (const value of ['', '   ', 'mailto:a@example.com', 'javascript:void(0)', 'tel:+123', 'ftp://example.com/x', 'data:text/html,x']) {
    assert.equal(normalizeUrl(value), null, value);
  }
  assert.equal(normalizeUrl('not a url'), null);
  assert.equal(normalizeUrl(/** @type {any} */ (undefined)), null);
  assert.equal(normalizeUrl('#top', 'https://example.com/a'), 'https://example.com/a');
});

test('normalizeUrl gives one address for the same page, with nothing left of an empty query or fragment', () => {
  for (const raw of ['https://example.com/a', 'https://example.com/a?', 'https://example.com/a#', 'https://example.com/a?#', 'https://example.com/a?&&#x', 'https://u:p@example.com:443/a?utm_source=x', 'https://@example.com/a?gclid#?b']) {
    assert.equal(normalizeUrl(raw), 'https://example.com/a', raw);
  }
  assert.equal(normalizeUrl("https://example.com:8080/a b??a='1'&&gclid=2&b=%c3#c"), 'https://example.com:8080/a%20b??a=%271%27&b=%C3');
});

test('normalizeUrl changes no URL object, because each change parses the whole address again', (t) => {
  for (const name of /** @type {const} */ (['hash', 'search', 'username', 'password'])) t.mock.setter(URL.prototype, name, () => assert.fail(`${name} was set`));
  assert.equal(normalizeUrl('https://u:p@example.com/a?utm_source=x&b=1#c'), 'https://example.com/a?b=1');
});

test('hostKey ignores case and a leading www, and keeps a port', () => {
  assert.equal(hostKey('WWW.Example.com'), 'example.com');
  assert.equal(hostKey('shop.example.com'), 'shop.example.com');
  assert.equal(hostKey('www.example.com:8080'), 'example.com:8080');
  assert.equal(hostKey('localhost:3000'), 'localhost:3000');
  assert.equal(hostKey('[::1]:8080'), '[::1]:8080');
  assert.equal(hostKey('[::1]'), '[::1]');
});

test('normalizeUrl upper-cases percent escapes so one page has one URL', () => {
  assert.equal(normalizeUrl('https://example.com/%c3%a7ocuk/?q=%e2%82%ac'), 'https://example.com/%C3%A7ocuk/?q=%E2%82%AC');
  assert.equal(normalizeUrl('https://example.com/çocuk/'), normalizeUrl('https://example.com/%c3%a7ocuk/'));
  assert.equal(normalizeUrl('https://example.com/100%25-off'), 'https://example.com/100%25-off');
});

test('isInternalUrl treats another port as another site, and the two schemes as one', () => {
  assert.equal(isInternalUrl('http://example.com/a', 'example.com'), true);
  assert.equal(isInternalUrl('https://example.com/a', 'example.com'), true);
  assert.equal(isInternalUrl('https://example.com:8443/a', 'example.com'), false);
  assert.equal(isInternalUrl('http://localhost:3000/a', 'localhost:3000'), true);
  assert.equal(isInternalUrl('http://localhost:9200/a', 'localhost:3000'), false);
  assert.equal(isInternalUrl('http://localhost/a', 'localhost:3000'), false);
  assert.equal(isInternalUrl('http://127.0.0.1:3000/a', '127.0.0.1:3000'), true);
  assert.equal(isInternalUrl('http://blog.example.com:8080/a', 'example.com:8080', true), true);
  assert.equal(isInternalUrl('http://blog.example.com/a', 'example.com:8080', true), false);
});

test('isInternalUrl treats www and apex as the same site and subdomains as external by default', () => {
  assert.equal(isInternalUrl('https://www.example.com/a', 'example.com'), true);
  assert.equal(isInternalUrl('https://example.com/a', 'www.example.com'), true);
  assert.equal(isInternalUrl('https://blog.example.com/a', 'example.com'), false);
  assert.equal(isInternalUrl('https://blog.example.com/a', 'example.com', true), true);
  assert.equal(isInternalUrl('https://notexample.com/a', 'example.com', true), false);
  assert.equal(isInternalUrl('nonsense', 'example.com'), false);
});

test('isInternalUrl parses no address that starts with the host of the site, and is not misled by one that only looks so', () => {
  const kept = parseUrl('x', 'https://example.com/');
  assert.equal(isInternalUrl('https://example.com/a', 'example.com'), true);
  assert.equal(isInternalUrl('http://example.com/', 'example.com'), true);
  assert.equal(parseUrl('x', 'https://example.com/'), kept, 'no other address was asked about in between');
  for (const url of ['https://example.com.evil.test/', 'https://example.com@evil.test/', 'https://example.com:8443/', 'ftp//example.com/', 'https://evil.test/https://example.com/']) {
    assert.equal(isInternalUrl(url, 'example.com'), false, url);
  }
  // `URL` drops the default port, so this address is not on a site at http://example.com:443.
  assert.equal(isInternalUrl('https://example.com:443/', 'example.com:443'), false);
  assert.equal(isInternalUrl(/** @type {any} */ (null), 'example.com'), false);
});

test('templateSignature groups URLs by first segment and depth', () => {
  assert.equal(templateSignature('https://example.com/'), '/#0');
  assert.equal(templateSignature('https://example.com/blog/a-post'), '/blog#2');
  assert.equal(templateSignature('https://example.com/blog/another-post?x=1'), '/blog#2');
  assert.equal(templateSignature('https://example.com/blog'), '/blog#1');
});

test('looksLikeHtmlUrl is false only for known non-HTML extensions', () => {
  assert.equal(looksLikeHtmlUrl('https://example.com/a/b'), true);
  assert.equal(looksLikeHtmlUrl('https://example.com/a/page.html'), true);
  assert.equal(looksLikeHtmlUrl('https://example.com/a/page.php?id=1'), true);
  assert.equal(looksLikeHtmlUrl('https://example.com/v1.2/docs'), true);
  assert.equal(looksLikeHtmlUrl('https://example.com/img/photo.JPG'), false);
  assert.equal(looksLikeHtmlUrl('https://example.com/files/report.pdf?dl=1'), false);
});

test('originOf returns null for invalid input', () => {
  assert.equal(originOf('https://example.com:8443/a?b#c'), 'https://example.com:8443');
  assert.equal(originOf('nope'), null);
});

/** Different letters outside ASCII, which cost `URL` the square of their number. @param {number} count */
const letters = (count) => Array.from({ length: count }, (_, i) => String.fromCodePoint(0x4e00 + i)).join('');
const SITE = 'https://site.test/a/b';

test('parseUrl gives what URL gives, whatever an address is made of, except for a host of more than 253 letters', () => {
  const pieces = {
    lead: ['', '', '', ' ', '\0\x1f ', '\n', '\u00a0'],
    scheme: ['https:', 'http:', 'HtTpS:', 'h\ttt\nps:', 'ws:', 'WSS:', 'ftp:', 'file:', 'foo:', 'mailto:', '', '', '', ':'],
    slashes: ['//', '//', '//', '', '/', '\\\\', '/\\', '\\/', '///', '\\/\\/', '/\t/', '\n//', '/\r\\', ' //'],
    user: ['', '', '', '', 'u@', 'u:p@', 'a@b@', '@', 'é@', 'u:LONG@', 'a@LONG@', '%40@', '/@', '?@', '#@', '[@'],
    host: ['LONG', 'LONG', 'LONG', 'LONG', 'LONG', 'LONG', 'a', 'example', 'bücher', '例え', 'é', 'e\u0301', '\u1112\u1161\u11ab', '😀', 'д', 'x\tn--', 'xn--bcher-kva', 'XN--', '%C3%A9', '%c3%\ta9', '%zz', '%', '%ff', '%2E', '%2F', '%40', '%78n--', '\u00ad', '。', '１', '1', '0x7f', '192.168.0.1', '[::1]', '[', ']', '<', ' ', ':', '\ud800'],
    long: ['é', '例', '😀', '%C3%A9'],
    tail: ['', '/', '/LONG?ö=ü#é', '\\LONG', '?LONG', '#LONG', ':80/', ':LONG/', ':', '/a@b', '/[x]', '/../x'],
    base: [undefined, undefined, SITE, 'http://site.test/', 'file:///a/b', 'foo://bar/x', 'mailto:a@site.test'],
  };
  let seed = 1;
  /** @template T @param {T[]} list @returns {T} */
  const pick = (list) => {
    seed = (seed * 48271) % 2147483647;
    return list[seed % list.length];
  };
  const seen = { kept: 0, refused: 0, tooLong: 0 };
  for (let i = 0; i < 6000; i += 1) {
    const host = Array.from({ length: 1 + (i % 4) }, () => pick(pieces.host)).join(pick(['.', '.', '']));
    const written = `${pick(pieces.lead)}${pick(pieces.scheme)}${pick(pieces.slashes)}${pick(pieces.user)}${host}${pick(pieces.tail)}`;
    // Only an address of more than 253 characters is looked at, wherever its many letters stand.
    const raw = `${written.replaceAll('LONG', pick(pieces.long).repeat(260))}${pick(['?', '/', '#'])}${'q'.repeat(260)}`;
    const base = pick(pieces.base);
    const url = URL.canParse(raw, base) ? new URL(raw, base) : null;
    // The host of a foo: or mailto: address is only copied, so no limit applies to it.
    const tooLong = url !== null && !/^(?:foo|mailto):/.test(url.href) && [...domainToUnicode(url.hostname)].length > 253;
    seen[url === null ? 'refused' : tooLong ? 'tooLong' : 'kept'] += 1;
    assert.equal(parseUrl(raw, base)?.href ?? null, tooLong ? null : url?.href ?? null, JSON.stringify([raw, base]));
    if (url !== null && !tooLong) assert.equal(parseUrl(url.href)?.href, url.href, 'what it gave, it gives again');
  }
  assert.ok(Math.min(...Object.values(seen)) > 250, JSON.stringify(seen));
});

test('parseUrl reads a host of 253 letters and not one of 254; a host in plain ASCII has no limit', () => {
  const path = `/${'p'.repeat(300)}`;
  for (const letter of ['é', '例', '😀', '%C3%A9']) {
    const name = (/** @type {number} */ count) => `https://${letter.repeat(count - 5)}.test`;
    for (const rest of [path, `:8080${path}`]) assert.equal(parseUrl(name(253) + rest)?.href, new URL(name(253) + rest).href, `253 letters, ${letter}`);
    assert.equal(parseUrl(name(254) + path), null, `254 letters, ${letter}`);
  }
  for (const host of [`${'a'.repeat(2000)}.test`, `${'xn--bcher-kva.'.repeat(70)}test`, 'bücher.example', 'b%C3%BCcher.example', 'xn--bcher-kva.example', '例え.テスト', '한국.example']) {
    assert.equal(parseUrl(`https://${host}${path}`)?.href, new URL(`https://${host}${path}`).href, host.slice(0, 30));
  }
  assert.equal(parseUrl(path, SITE)?.href, `https://site.test${path}`);
  assert.equal(parseUrl('https://exa mple.test/'), null);
});

test('an international host of more than 1,012 characters in ASCII is not read, however it is written', () => {
  // Each ㌖ stands for six letters; the plain label after them makes the length exact.
  const typed = (/** @type {number} */ length, lead = '') => {
    const start = `${lead}${'㌖'.repeat(150)}.test.`;
    return `https://${start}${'a'.repeat(length - new URL(`https://${start}a/`).hostname.length + 1)}/`;
  };
  assert.ok([...typed(1013)].length < 253, 'few letters as typed');
  const written = (/** @type {number} */ length) => new URL(typed(length)).href;
  for (const form of [typed, written, (/** @type {number} */ length) => typed(length, 'www.'), (/** @type {number} */ length) => written(length).replace('xn--', 'X%4e--')]) {
    const url = parseUrl(form(1012));
    assert.equal(url?.hostname.length, 1012);
    assert.equal(parseUrl(url?.href ?? '')?.href, url?.href, 'what it gave, it gives again');
    assert.equal(parseUrl(form(1013)), null);
  }
  const relative = parseUrl('x', written(1012));
  assert.equal(relative?.href, `${written(1012)}x`);
  // No label of these hosts is in xn-- form, and that of a foo: address is not converted.
  for (const url of [`https://axn--${'a'.repeat(2000)}.test/`, `foo://xn--${'a'.repeat(2000)}/`]) assert.equal(parseUrl(url)?.href, url);
  // A letter with 64,000 accents in the wrong order takes `URL` a second of CPU, and then it refuses the address.
  const slow = `https://XN--q-xbb${'a'.repeat(31_999)}65138d${'a'.repeat(31_999)}/`;
  assertWithin(cpuMs(() => assert.equal(parseUrl(slow), null)), 200, 'a label of 64,013 characters');
});

test('parseUrl keeps the answer to the last question, and answers the others anew', () => {
  const first = parseUrl('x?a=1#b', SITE);
  assert.equal(parseUrl('x?a=1#b', SITE), first, 'the same object: an address is parsed once for the readers that ask for it in turn');
  assert.equal(parseUrl('x?a=1#b', 'http://other.test/')?.href, 'http://other.test/x?a=1#b');
  assert.equal(parseUrl('x?a=1#b'), null);
  assert.equal(parseUrl('y', SITE)?.href, 'https://site.test/a/y');
  assert.equal(parseUrl('x?a=1#b', SITE)?.href, 'https://site.test/a/x?a=1#b');
  assert.equal(parseUrl('https://exa mple.test/'), null);
  assert.equal(parseUrl('https://exa mple.test/'), null);
});

test('a host of 16,300 different letters costs next to nothing, however it is written', () => {
  // One of them takes `URL` a second of CPU.
  const host = letters(16_300);
  /** @type {[string, string?][]} */
  const ways = [
    [`https://${host}/`], [`HTTP://${host}`], [`ws:${host}/`], [`WSS:/${host}?q`], [`ftp:\\\\${host}#f`], [`https:/\\//${host}\\x`], [`file://${host}/`], [`file://${host}@a/`], [`file://a:${host}/`],
    [`\0 \x1fhttps://${host}/`], [`h\tt\ntp\rs:/\t/${host}/`], [`https://u:p@${host}/`], [`https://a@b@${host}/`], [`https://${host}:8080/`],
    [`https://www.${host}.test/`], [`https://${encodeURIComponent(host)}/`], [`https://%61${host}/`], [`https://[${host}/`], [`https://a[${host}/`], [`https://a[/${host}`],
    [`//${host}/`, SITE], [`\\\\${host}/`, SITE], [`/\\${host}/`, SITE], [` \\\n/${host}/`, SITE], [`https:\\/${host}/`, SITE], [`http:${host}/`, SITE], [`http:/${host}/`, SITE], [`//${host}/`, 'file:///a'],
  ];
  for (const [raw, base] of ways) {
    const name = JSON.stringify([raw.replace(host, 'HOST').replace(encodeURIComponent(host), 'ESCAPED'), base]);
    assertWithin(cpuMs(() => assert.equal(parseUrl(raw, base), null, name)), 200, name);
  }
});

test('originOf does not read the address inside a blob: address', () => {
  assertWithin(cpuMs(() => assert.equal(originOf(`blob:https://${letters(16_300)}/x`), null)), 200, 'a blob: address with a long host');
});

test('hidden characters: controls, direction overrides and tag characters are removed from page text, tab and line breaks kept by clip', async () => {
  const { clip, collapseWhitespace, stripHidden } = await import('../../plugin/server/src/util/strings.js');
  const esc = String.fromCodePoint(0x1b);
  const rlo = String.fromCodePoint(0x202e);
  const tag = String.fromCodePoint(0xe0049, 0xe0047);
  const zwj = String.fromCodePoint(0x200d);
  assert.equal(collapseWhitespace(`Home ${rlo}exe.gpj ${esc}]0;x${String.fromCodePoint(7)} ${tag}`), 'Home exe.gpj ]0;x');
  assert.equal(clip(`a\tb\nc${esc}${tag}`), 'a\tb\nc');
  assert.equal(stripHidden(`family 👨${zwj}👩${zwj}👧`), `family 👨${zwj}👩${zwj}👧`, 'a zero-width joiner in an emoji stays');
  assert.equal(clip('x'.repeat(10) + rlo, 5), 'xxxx…');
  assert.equal(clip('abc😀def', 5), 'abc…', 'never half of a character outside the Basic Multilingual Plane');
  assert.equal(clip('ab😀def', 5), 'ab😀…');
});

test('what URL leaves out at the end of an address does not count as letters of its host', () => {
  for (const raw of [`https://münchen.example${'\u0001'.repeat(250)}`, `https://münchen.example${' '.repeat(250)}`, `https://xn--mnchen-3ya.example${' \t\n'.repeat(400)}`]) {
    assert.equal(parseUrl(raw)?.href, 'https://xn--mnchen-3ya.example/', JSON.stringify(raw.slice(0, 40)));
  }
});
