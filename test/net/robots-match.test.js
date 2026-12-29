// robots.txt rules evaluated in linear time, with the same answers as the
// quadratic matcher of Google's robotstxt library, which robots-parser 3.0.1
// (used up to version 0.1.0) also implements.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { compileRule, createDecider, decidingRule, finder, rulePath, ruleMatches } from '../../plugin/server/src/net/robots-match.js';
import { groupFor, parseRobotsTxt } from '../../plugin/server/src/net/robots-parse.js';
import { loadRobots } from '../../plugin/server/src/net/robots.js';
import { assertWithin, cpuNow } from '../helpers/timing.js';
import { fakeFetch } from './fake-fetch.js';

const ORIGIN = 'https://site.test';

/**
 * Google's matcher: every length of the path the pattern can match so far is
 * kept while the pattern is read; `*` matches any run, a final `$` the end.
 * @param {string} pattern
 * @param {string} path
 */
function referenceMatches(pattern, path) {
  let lengths = [0];
  for (let p = 0; p < pattern.length; p += 1) {
    if (pattern[p] === '$' && p + 1 === pattern.length) return lengths[lengths.length - 1] === path.length;
    if (pattern[p] === '*') {
      lengths = Array.from({ length: path.length - lengths[0] + 1 }, (_, i) => lengths[0] + i);
    } else {
      lengths = lengths.filter((length) => length < path.length && path[length] === pattern[p]).map((length) => length + 1);
      if (lengths.length === 0) return false;
    }
  }
  return true;
}

/**
 * Whether the reference allows `path`: the longest matching pattern decides, allow on a tie.
 * @param {{pattern: string, allow: boolean}[]} rules
 * @param {string} path
 */
function referenceAllows(rules, path) {
  /** @type {{pattern: string, allow: boolean}|null} */
  let chosen = null;
  for (const rule of rules) {
    if (!referenceMatches(rule.pattern, path)) continue;
    if (chosen === null || rule.pattern.length > chosen.pattern.length || (rule.pattern.length === chosen.pattern.length && rule.allow && !chosen.allow)) chosen = rule;
  }
  return chosen === null || chosen.allow;
}

/** A small deterministic generator, so a failure can be replayed. */
function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

test('the linear matcher gives the reference matcher\'s answer for random patterns and paths', () => {
  const next = random(20261112);
  /** @param {string} alphabet @param {number} max */
  const word = (alphabet, max) => Array.from({ length: Math.floor(next() * max) }, () => alphabet[Math.floor(next() * alphabet.length)]).join('');
  for (let round = 0; round < 3000; round += 1) {
    const lines = Array.from({ length: 1 + Math.floor(next() * 4) }, () => `${next() < 0.5 ? 'Allow' : 'Disallow'}: /${word('ab*$/', 7)}`);
    const text = `User-agent: *\n${lines.join('\n')}\n`;
    const stored = groupFor(parseRobotsTxt(text), ['Seekwide']);
    assert.ok(stored !== null);
    const decide = createDecider();
    for (let probe = 0; probe < 5; probe += 1) {
      const url = `${ORIGIN}/${word('ab$/', 9)}`;
      const path = new URL(url).pathname;
      const expected = referenceAllows(stored.rules.flat(), path);
      assert.equal(decide(stored, path)?.allow ?? true, expected, `${text}${url}`);
    }
  }
});

test('wildcards and the end anchor follow RFC 9309', () => {
  /** @param {string} pattern @param {string} path */
  const match = (pattern, path) => ruleMatches(compileRule({ pattern, allow: false }), path);
  assert.equal(match('/a*b', '/axxb/more'), true);
  assert.equal(match('/a*b$', '/axxb'), true);
  assert.equal(match('/a*b$', '/axxb/more'), false);
  assert.equal(match('/a$', '/a'), true);
  assert.equal(match('/a$', '/ab'), false);
  assert.equal(match('/a$b', '/a$b'), true, 'a $ that does not end the pattern is a literal');
  assert.equal(match('*.php$', '/x.php'), true);
  assert.equal(match('/ab*ba', '/aba'), false, 'pieces do not overlap');
});

test('the search of a path gives what indexOf gives, for every piece and from every place', () => {
  const next = random(20261227);
  /** @param {number} below */
  const upTo = (below) => Math.floor(next() * below);
  const seen = { 'short found': 0, 'short missing': 0, 'long found': 0, 'long missing': 0 };
  for (let round = 0; round < 300; round += 1) {
    // Few letters, or one short period: the parts of a path repeat, overlap, and stand together at the wrong distance.
    const letters = ['ab', 'aab', 'abc/'][round % 3];
    /** @param {number} length */
    const word = (length) => (upTo(4) === 0 ? letters.repeat(length).slice(0, length) : Array.from({ length }, () => letters[upTo(letters.length)]).join(''));
    const path = `/${word(upTo(round % 4 === 0 ? 900 : 90))}`;
    /** @param {number} length */
    const cut = (length) => path.slice(upTo(path.length)).slice(0, length);
    const find = finder(path);
    // The first 100 searches for short pieces are made with indexOf itself, the others in tables.
    for (let probe = 0; probe < 300; probe += 1) {
      const length = upTo([6, 34, 140, 1000][upTo(4)]);
      const taken = cut(length);
      const at = upTo(taken.length);
      const piece = [taken, `${taken.slice(0, at)}${word(1)}${taken.slice(at + 1)}`, `${taken}${cut(length)}`, word(length)][upTo(4)];
      const last = path.lastIndexOf(piece);
      const from = [0, upTo(path.length + 1), Math.max(last, 0), Math.min(last + 1, path.length)][upTo(4)];
      const expected = path.indexOf(piece, from);
      const found = find(piece, from);
      if (found !== expected) assert.fail(`${found}, not ${expected}, for "${piece}" from ${from} in "${path}" (search ${probe + 1})`);
      seen[/** @type {keyof typeof seen} */ (`${piece.length > 32 ? 'long' : 'short'} ${expected === -1 ? 'missing' : 'found'}`)] += 1;
    }
  }
  assert.ok(Object.values(seen).every((count) => count > 1000), `every kind is among the searches: ${JSON.stringify(seen)}`);
});

test('groups that share lists of rules are decided as if each had its own copy of them, whatever path was asked before', () => {
  const next = random(20261228);
  /** @param {string} alphabet @param {number} max */
  const word = (alphabet, max) => Array.from({ length: Math.floor(next() * max) }, () => alphabet[Math.floor(next() * alphabet.length)]).join('');
  /** @template T @param {T[]} list @returns {T} */
  const pick = (list) => list[Math.floor(next() * list.length)];
  for (let round = 0; round < 500; round += 1) {
    const lists = Array.from({ length: 4 }, () => Array.from({ length: Math.floor(next() * 4) }, () => ({ pattern: `/${word('ab*$', 5)}`, allow: next() < 0.5 })));
    const groups = Array.from({ length: 5 }, () => ({ rules: lists.filter(() => next() < 0.5) }));
    const paths = Array.from({ length: 4 }, () => `/${word('ab$', 7)}`);
    const decide = createDecider();
    for (let question = 0; question < 40; question += 1) {
      const group = pick(groups);
      const path = pick(paths);
      assert.deepEqual(decide(group, path), decidingRule(group.rules.flat().map(compileRule), path), `${JSON.stringify(group)} ${path}`);
    }
  }
});

test('an address of one letter again and again is checked quickly against 500 KiB of rules with that letter', async () => {
  // With indexOf alone one address took about a second with the short pieces and 0.2 with the long ones; now less than 10 ms.
  const half = 'a'.repeat(350);
  const head = 'user-agent:*\ndisallow:/\n';
  /** @type {[string, (i: number) => string, string, number][]} The last two: an address that a rule opens, and the budget. */
  const files = [
    ['39,000 short pieces', (i) => `allow:*a${i.toString(36).padStart(4, '0')}`, `${half}0007${half}`, 3500],
    ['700 long pieces, each with another letter in its middle', () => `allow:*${half}0${half}`, `${half}aa0${half}`, 2000],
  ];
  for (const [what, line, open, budget] of files) {
    const count = Math.floor((500 * 1024 - head.length) / (line(0).length + 1));
    const text = `${head}${Array.from({ length: count }, (_, i) => line(i)).join('\n')}\n`;
    const { fetch } = fakeFetch({ [`${ORIGIN}/robots.txt`]: { status: 200, text } });
    const robots = await loadRobots(ORIGIN, { fetch });
    const started = cpuNow();
    for (let i = 0; i < 20; i += 1) assert.equal(robots.isAllowed(`${ORIGIN}/${'a'.repeat(2000)}${i}`), false, what);
    assertWithin(cpuNow() - started, budget, `20 addresses of 2000 letters and ${what}`);
    assert.equal(robots.isAllowed(`${ORIGIN}/${open}`), true, what);
  }
});

test('an address far longer than any the crawler keeps is refused at once when its rules would take long to search for', async () => {
  // The redirect of a linked site can lead to one, and no rule here matches it. With the tables of a shorter address it took over two
  // minutes with the first file, 4 seconds and 500 MB with the second; with indexOf alone it took 40 seconds with the third.
  const next = random(20261229);
  const mixed = Array.from({ length: 96_000 }, () => Math.floor(next() * 36).toString(36)).join('');
  const lengths = [...Array.from({ length: 31 }, (_, i) => i + 2), 64, 128, 256, 512, 1024, 2048, 4096, 8192];
  /** @type {[string, string[], string][]} */
  const files = [
    ['one piece of 16,384 letters', [`allow:*${'~'.repeat(16_384)}`], mixed],
    ['pieces of 2 to 8,192 letters', [...Array.from({ length: 101 }, () => 'allow:*~~'), ...lengths.map((length) => `allow:*${'~'.repeat(length)}`)], mixed],
    ['39,000 short pieces', Array.from({ length: 39_000 }, (_, i) => `allow:*a${i.toString(36).padStart(4, '0')}`), 'a'.repeat(96_000)],
  ];
  for (const [what, lines, address] of files) {
    const { fetch } = fakeFetch({ [`${ORIGIN}/robots.txt`]: { status: 200, text: `user-agent:*\n${lines.join('\n')}\n` } });
    const robots = await loadRobots(ORIGIN, { fetch });
    const started = cpuNow();
    assert.equal(robots.isAllowed(`${ORIGIN}/${address}`), false, what);
    assertWithin(cpuNow() - started, 1000, `an address of 96,000 characters and ${what}`);
    assert.equal(robots.isAllowed(`${ORIGIN}/${address.slice(0, 2000)}`), true, `${what}: a shorter address is answered by the rules`);
  }
});

test('the search of a path longer than any the crawler keeps gives what indexOf gives, without the tables that would take seconds', () => {
  const next = random(20261229);
  const path = `/${Array.from({ length: 36_000 }, () => Math.floor(next() * 36).toString(36)).join('')}`;
  const long = path.slice(5000, 5000 + 16_384);
  const started = cpuNow();
  const find = finder(path);
  // The table for this one piece took 5 seconds: V8 gives all strings of one length over 16,383 the same hash.
  assert.deepEqual([find(long, 0), find(long, 5001), find(`${long}/`, 0)], [5000, -1, -1]);
  assertWithin(cpuNow() - started, 1000, 'three searches of 36,000 characters');
});

test('an address of a few thousand characters, like that of a login page, is answered exactly for ordinary rules', async () => {
  const next = random(20261230);
  /** @param {string} alphabet @param {number} length */
  const word = (alphabet, length) => Array.from({ length }, () => alphabet[Math.floor(next() * alphabet.length)]).join('');
  const lines = Array.from({ length: 400 }, () => `${next() < 0.5 ? 'Allow' : 'Disallow'}: /${next() < 0.3 ? 'sso' : ''}*${word('abc=', 3 + Math.floor(next() * 5))}*${word('abc&', 2 + Math.floor(next() * 4))}${next() < 0.2 ? '$' : ''}`);
  const text = `User-agent: *\n${lines.join('\n')}\n`;
  const { fetch } = fakeFetch({ [`${ORIGIN}/robots.txt`]: { status: 200, text }, 'https://large.test/robots.txt': { status: 200, text: `User-agent: *\n${Array.from({ length: 2000 }, (_, i) => `Disallow: /*?filter${1000 + i}=`).join('\n')}\n` } });
  const robots = await loadRobots(ORIGIN, { fetch });
  const rules = groupFor(parseRobotsTxt(text), ['Seekwide'])?.rules.flat().map(compileRule) ?? [];
  const answers = Array.from({ length: 60 }, () => {
    const url = `${ORIGIN}/sso?SAMLRequest=${word('abcdefgh', 6000)}`;
    const path = rulePath(url);
    const expected = decidingRule(rules, path, (piece, from) => path.indexOf(piece, from))?.allow ?? true;
    assert.equal(robots.isAllowed(url), expected);
    return expected;
  });
  assert.ok(answers.includes(true) && answers.includes(false), 'some are allowed and some are not');

  const large = await loadRobots('https://large.test', { fetch });
  const rest = `=${'x'.repeat(3980)}`;
  assert.deepEqual(['filter', 'filter2999'].map((name) => large.isAllowed(`https://large.test/?${name}${rest}`)), [true, false], '2,000 rules and 4,000 characters');
});

test('a 500 KiB file of wildcard rules and a long URL are evaluated quickly', async () => {
  // One check of a 2000-character path took about 3.6 s with the quadratic matcher robots-parser used.
  const rule = `Disallow: /*${'a*'.repeat(16)}b`;
  const text = `User-agent: *\n${`${rule}\n`.repeat(Math.floor((500 * 1024) / (rule.length + 1)) - 1)}`;
  const { fetch } = fakeFetch({ [`${ORIGIN}/robots.txt`]: { status: 200, text } });
  const robots = await loadRobots(ORIGIN, { fetch });
  const started = cpuNow();
  for (let i = 0; i < 20; i += 1) assert.equal(robots.isAllowed(`${ORIGIN}/${'a'.repeat(2000)}${i}`), true);
  assertWithin(cpuNow() - started, 3000, '20 checks of a 2000-character path against 500 KiB of wildcard rules');
  assert.equal(robots.isAllowed(`${ORIGIN}/${'a'.repeat(30)}b`), false);
});

test('no group decides nothing, and a rule compiles to the pieces between its wildcards', () => {
  assert.equal(createDecider()(null, '/a'), null);
  assert.deepEqual([{ pattern: '/a*b$', allow: false }, { pattern: '/c', allow: true }].map(compileRule), [
    { length: 5, allow: false, pieces: ['/a', 'b'], anchored: true },
    { length: 2, allow: true, pieces: ['/c'], anchored: false },
  ]);
  assert.deepEqual(compileRule({ pattern: '/a***b**', allow: false }).pieces, ['/a', 'b', ''], 'a run of wildcards is one');
});
