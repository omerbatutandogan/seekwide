// Reading robots.txt into groups: robots-parser 3.0.1's reading (used up to
// version 0.1.0), except that a record outside the protocol no longer ends the
// run of User-agent lines that starts a group (RFC 9309 2.2.4).

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { agentToken, groupFor, parseRobotsTxt } from '../../plugin/server/src/net/robots-parse.js';
import { loadRobots } from '../../plugin/server/src/net/robots.js';
import { assertWithin, cpuNow } from '../helpers/timing.js';
import { fakeFetch } from './fake-fetch.js';

/** @import { RobotsGroup } from '../../plugin/server/src/net/robots-parse.js' */

const ORIGIN = 'https://example.test';

/** @param {string} text */
async function robotsOf(text) {
  const { fetch } = fakeFetch({ [`${ORIGIN}/robots.txt`]: { status: 200, text } });
  return loadRobots(ORIGIN, { fetch });
}

test('a Sitemap or unknown record between User-agent lines does not end the group (RFC 9309 2.2.4)', async () => {
  for (const between of ['Sitemap: https://example.test/sitemap.xml', 'Noindex: /z', 'Host: example.test']) {
    const robots = await robotsOf(`User-agent: seekwide\n${between}\nUser-agent: other\nDisallow: /x\n`);
    assert.equal(robots.isAllowed(`${ORIGIN}/x`), false, between);
    assert.equal(robots.isAllowed(`${ORIGIN}/y`), true, between);
    assert.equal(robots.allowsAgents(`${ORIGIN}/x`, ['other']), false, between);
  }
  const sitemaps = await robotsOf('User-agent: seekwide\nSitemap: https://example.test/s.xml\nUser-agent: other\nDisallow: /x\n');
  assert.deepEqual(sitemaps.summary.sitemaps, ['https://example.test/s.xml']);
});

test('a rule ends the run, so the next User-agent starts a new group', async () => {
  const robots = await robotsOf('User-agent: seekwide\nDisallow: /a\nUser-agent: other\nDisallow: /x\n');
  assert.equal(robots.isAllowed(`${ORIGIN}/a`), false);
  assert.equal(robots.isAllowed(`${ORIGIN}/x`), true);
});

/** The rules and the delay of each agent, as one text. @param {string} text */
function groupsOf(text) {
  return Object.fromEntries([...parseRobotsTxt(text).groups].map(([agent, { rules, crawlDelay }]) => [agent, [
    ...rules.flat().map(({ pattern, allow }) => `${allow ? 'Allow' : 'Disallow'} ${pattern}`),
    ...(crawlDelay === undefined ? [] : [`delay ${crawlDelay}`]),
  ].join(', ')]));
}

test('only a rule ends the run of User-agent lines: a Crawl-delay does not, and every agent keeps its own delay', () => {
  /** @type {[string, string, Record<string, string>][]} */
  const files = [
    ['a delay of the first agent', 'User-agent: seekwide\nCrawl-delay: 4\nUser-agent: other\nDisallow: /x', { seekwide: 'Disallow /x, delay 4', other: 'Disallow /x' }],
    ['a delay of each', 'User-agent: a\nCrawl-delay: 5\nUser-agent: b\nCrawl-delay: 1\nDisallow: /x', { a: 'Disallow /x, delay 5', b: 'Disallow /x, delay 1' }],
    ['two blocks that only a blank line divides', 'User-agent: slowbot\nCrawl-delay: 10\n\nUser-agent: *\nDisallow: /cart', { slowbot: 'Disallow /cart, delay 10', '*': 'Disallow /cart' }],
    ['a delay for all, then one bot that is shut out: the file closes the site', 'User-agent: *\nCrawl-delay: 10\n\nUser-agent: BadBot\nDisallow: /', { '*': 'Disallow /, delay 10', badbot: 'Disallow /' }],
    ['one delay after both agents', 'User-agent: a\nUser-agent: b\nCrawl-delay: 5\nDisallow: /x', { a: 'Disallow /x, delay 5', b: 'Disallow /x, delay 5' }],
    ['an Allow is a rule of the group too', 'User-agent: a\nCrawl-delay: 5\nUser-agent: b\nAllow: /x', { a: 'Allow /x, delay 5', b: 'Allow /x' }],
    ['a comment and a Sitemap line after the delay', 'User-agent: a\nCrawl-delay: 2\n# all others\nSitemap: https://s.test/s.xml\nUser-agent: *\nDisallow: /admin', { a: 'Disallow /admin, delay 2', '*': 'Disallow /admin' }],
    ['one agent in two groups', 'User-agent: a\nDisallow: /x\nUser-agent: a\nCrawl-delay: 3\nUser-agent: b\nAllow: /x', { a: 'Disallow /x, Allow /x, delay 3', b: 'Allow /x' }],
    ['a delay that is no number', 'User-agent: a\nCrawl-delay: slow\nUser-agent: b\nDisallow: /x', { a: 'Disallow /x', b: 'Disallow /x' }],
    ['a rule before the delay', 'User-agent: a\nDisallow: /x\nCrawl-delay: 5\nUser-agent: b\nDisallow: /y', { a: 'Disallow /x, delay 5', b: 'Disallow /y' }],
    ['an empty Disallow is a rule', 'User-agent: a\nDisallow:\nCrawl-delay: 5\nUser-agent: b\nDisallow: /', { a: 'delay 5', b: 'Disallow /' }],
    ['a delay without a rule after it', 'User-agent: a\nDisallow: /x\nUser-agent: b\nCrawl-delay: 5', { a: 'Disallow /x', b: 'delay 5' }],
    ['records of other crawlers', 'User-agent: a\nHost: s.test\nClean-param: ref /\nRequest-rate: 1/5\nUser-agent: b\nDisallow: /x', { a: 'Disallow /x', b: 'Disallow /x' }],
  ];
  for (const [what, text, expected] of files) assert.deepEqual(groupsOf(text), expected, what);
});

test('a rule with a long path is encoded once, however many agents its group names', () => {
  const agents = Array.from({ length: 1000 }, (_, i) => `User-agent: bot${i}`);
  const rules = Array.from({ length: 100 }, (_, i) => `Disallow: /${i}${'/é'.repeat(500)}`);
  const started = cpuNow();
  const { groups } = parseRobotsTxt([...agents, ...rules].join('\n'));
  // 50 ms here; 15 seconds when each agent had the rule encoded again.
  assertWithin(cpuNow() - started, 2000, '100 rules for 1000 agents');
  assert.deepEqual([groups.size, groups.get('bot999')?.rules.flat().length], [1000, 100]);
  assert.deepEqual(groups.get('bot999')?.rules.flat()[7], { pattern: `/7${'/%C3%A9'.repeat(500)}`, allow: false });
});

/** As many of the lines `make(0)`, `make(1)` … as fit into `bytes`, line ends included. @param {number} bytes @param {(i: number) => string} make */
function linesOf(bytes, make) {
  /** @type {string[]} */
  const lines = [];
  for (let size = make(0).length + 1; size <= bytes; size += make(lines.length).length + 1) lines.push(make(lines.length));
  return lines;
}

test('a group of tens of thousands of names and lines is read once, not once per name and line', () => {
  // 500 KiB each, the most Seekwide reads: one half names, the other half lines for them. With a copy of every rule for every name the
  // first and the third did not finish in 12 seconds, the second ran out of memory, and the delays took 5 seconds; now 90 ms at most.
  const names = linesOf(250_000, (i) => `user-agent:${i.toString(36)}`);
  const last = names[names.length - 1].slice('user-agent:'.length);
  const rule = { pattern: '/', allow: true };
  /** @type {[string, string[], string, {lists: number, rules: number|undefined, first: object|undefined, delay: number|undefined}][]} */
  const files = [
    ['names and rules', names, 'allow:/', { lists: 1, rules: 32_768, first: rule, delay: undefined }],
    ['one name again and again, and rules', names.map(() => names[0]), 'allow:/', { lists: 1, rules: 32_768, first: rule, delay: undefined }],
    ['names and rules without a value', names, 'allow:', { lists: 1, rules: 0, first: undefined, delay: undefined }],
    ['names and delays', names, 'crawl-delay:1', { lists: 0, rules: undefined, first: undefined, delay: 1 }],
  ];
  for (const [what, agents, line, expected] of files) {
    const text = [...agents, ...linesOf(262_144, () => line)].join('\n');
    const started = cpuNow();
    const { groups } = parseRobotsTxt(text);
    assertWithin(cpuNow() - started, 2000, what);
    assert.equal(groups.size, new Set(agents).size, what);
    const [one, other] = ['0', agents === names ? last : '0'].map((agent) => /** @type {RobotsGroup} */ (groups.get(agent)));
    for (const group of [one, other]) {
      const [list] = group.rules;
      assert.deepEqual({ lists: group.rules.length, rules: list?.length, first: list?.[0], delay: group.crawlDelay }, expected, what);
    }
    assert.ok(one.rules[0] === other.rules[0], `${what}: one list, not a copy for each name`);
  }
});

/**
 * The groups with every rule copied to every agent, as up to version 0.25.0, and the agents whose group has an `Allow` or
 * `Disallow` line. One thing is left out: an agent that one run of `User-agent` lines names twice got each rule twice,
 * which decides nothing.
 * @param {string} text
 */
function copiedGroups(text) {
  /** @type {Map<string, {rules: {pattern: string, allow: boolean}[], crawlDelay?: number, ruled?: boolean}>} */
  const groups = new Map();
  const named = new Set();
  /** @type {string[]} */
  let agents = [];
  /** @type {string[]} */
  let paced = [];
  let afterRule = false;
  let afterDelay = false;
  for (const line of text.split('\n')) {
    const [name, value = ''] = line.split('#')[0].trim().split(/: ?/);
    if (name === 'User-agent') {
      if (afterRule) agents = [];
      if (afterRule || afterDelay) paced = [];
      [afterRule, afterDelay] = [false, false];
      if (value === '') continue;
      named.add(value);
      if (!agents.includes(value)) agents.push(value);
      if (!paced.includes(value)) paced.push(value);
    }
    afterRule ||= name === 'Allow' || name === 'Disallow';
    afterDelay ||= name === 'Crawl-delay';
    if (name !== 'Allow' && name !== 'Disallow' && name !== 'Crawl-delay') continue;
    for (const agent of name === 'Crawl-delay' ? paced : agents) {
      const group = groups.get(agent) ?? { rules: [] };
      groups.set(agent, group);
      if (name !== 'Crawl-delay') group.ruled = true;
      if (name !== 'Crawl-delay' && value !== '') group.rules.push({ pattern: value, allow: name === 'Allow' });
      if (name === 'Crawl-delay' && !Number.isNaN(Number(value))) group.crawlDelay = Number(value);
    }
  }
  return { groups: [...groups].map(([agent, { rules, crawlDelay, ruled = false }]) => ({ agent, rules, crawlDelay, ruled })), named: [...named] };
}

test('generated files: sharing one list between the agents of a group reads every file as copying each rule to each agent did', () => {
  const lines = [
    ...['seekwide', '*', 'other', 'seekwide', 'third', ''].map((agent) => `User-agent: ${agent}`), 'User-agent: *', 'User-agent: other',
    'Allow: /a', 'Allow: /b*', 'Allow:', 'Disallow: /', 'Disallow: /a/b$', 'Disallow:', 'Crawl-delay: 3', 'Crawl-delay: 7', 'Crawl-delay:', 'Crawl-delay: soon',
    'Sitemap: https://example.test/s.xml', '', '# a comment', 'Disallow: /c # a comment',
  ];
  let state = 20261226;
  /** @param {number} below */
  const next = (below) => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * below);
  };
  for (let round = 0; round < 10_000; round += 1) {
    const text = Array.from({ length: 1 + next(14) }, () => lines[next(lines.length)]).join('\n');
    const { groups, named } = parseRobotsTxt(text);
    const read = [...groups].map(([agent, { rules, crawlDelay }]) => ({ agent, rules: rules.flat(), crawlDelay, ruled: rules.length > 0 }));
    const expected = copiedGroups(text);
    assert.deepEqual(read, expected.groups, text);
    assert.deepEqual([...named], expected.named, text);
  }
});

test('lines are read as robots-parser 3.0.1 read them', () => {
  const text = [
    '# a comment',
    'garbage without a colon',
    ': no name',
    'USER-AGENT: SeekWide/0.1 # version and comment',
    '',
    'user-agent:',
    'Disallow: /private # trailing comment',
    'Allow:',
    'Disallow: /ü',
    'Disallow: /%7euser',
    'Crawl-delay: not a number',
    'Crawl-delay:',
    'Sitemap:',
    'sitemap: /relative.xml',
  ].join('\r\n');
  const parsed = parseRobotsTxt(text);
  assert.deepEqual([...parsed.groups.keys()], ['seekwide']);
  assert.deepEqual(parsed.groups.get('seekwide'), {
    rules: [[{ pattern: '/private', allow: false }, { pattern: '/%C3%BC', allow: false }, { pattern: '/%7Euser', allow: false }]],
    crawlDelay: 0,
  });
  assert.deepEqual(parsed.sitemaps, ['/relative.xml']);
  assert.deepEqual([...parsed.named], ['seekwide']);
  // Bare CR ends a line too.
  assert.deepEqual(parseRobotsTxt('User-agent: *\rDisallow: /x').groups.get('*')?.rules, [[{ pattern: '/x', allow: false }]]);
});

test('groups of one agent are merged, and an agent without a group follows *', () => {
  const parsed = parseRobotsTxt('User-agent: seekwide\nDisallow: /one\nUser-agent: *\nDisallow: /star\nCrawl-delay: 2\nUser-agent: seekwide\nDisallow: /two\n');
  assert.deepEqual(groupFor(parsed, ['Seekwide'])?.rules.flat().map((rule) => rule.pattern), ['/one', '/two']);
  assert.equal(groupFor(parsed, ['Seekwide'])?.crawlDelay, undefined);
  assert.equal(groupFor(parsed, ['Googlebot-Image', 'Googlebot'])?.crawlDelay, 2);
  assert.equal(groupFor(parseRobotsTxt('User-agent: other\nDisallow: /\n'), ['seekwide']), null);
});

test('a token named only in a group without rules: the crawler falls back to *, another crawler is allowed', async () => {
  const robots = await robotsOf('User-agent: googlebot\n\nUser-agent: *\nDisallow: /\n\nUser-agent: seekwide\n');
  // An empty line does not end a run either: googlebot and * share the Disallow.
  assert.equal(robots.allowsAgents(`${ORIGIN}/x`, ['Googlebot']), false);
  assert.equal(robots.isAllowed(`${ORIGIN}/x`), false);
  assert.equal(robots.allowsAgents(`${ORIGIN}/x`, ['seekwide']), true);
});

test('agentToken lower-cases, drops the version and trims', () => {
  assert.equal(agentToken(' Googlebot-Image/2.1 '), 'googlebot-image');
  assert.equal(agentToken('*'), '*');
});

test('a file with CR line ends names its agents like any other (0.1.0 read their names only at LF)', async () => {
  for (const end of ['\n', '\r\n', '\r']) {
    const robots = await robotsOf(['User-agent: *', 'Disallow: /', 'User-agent: Googlebot-Image'].join(end));
    assert.equal(robots.allowsAgents(`${ORIGIN}/a.png`, ['Googlebot-Image', 'Googlebot']), true, JSON.stringify(end));
    assert.equal(robots.isAllowed(`${ORIGIN}/a.png`), false, JSON.stringify(end));
  }
});
