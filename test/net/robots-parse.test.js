// Reading robots.txt into groups: robots-parser 3.0.1's reading (used up to
// version 0.1.0), except that a record outside the protocol no longer ends the
// run of User-agent lines that starts a group (RFC 9309 2.2.4).

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { agentToken, groupFor, parseRobotsTxt } from '../../plugin/server/src/net/robots-parse.js';
import { loadRobots } from '../../plugin/server/src/net/robots.js';
import { assertWithin, cpuNow } from '../helpers/timing.js';
import { fakeFetch } from './fake-fetch.js';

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
    ...rules.map(({ pattern, allow }) => `${allow ? 'Allow' : 'Disallow'} ${pattern}`),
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
  assert.deepEqual([groups.size, groups.get('bot999')?.rules.length], [1000, 100]);
  assert.deepEqual(groups.get('bot999')?.rules[7], { pattern: `/7${'/%C3%A9'.repeat(500)}`, allow: false });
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
    rules: [{ pattern: '/private', allow: false }, { pattern: '/%C3%BC', allow: false }, { pattern: '/%7Euser', allow: false }],
    crawlDelay: 0,
  });
  assert.deepEqual(parsed.sitemaps, ['/relative.xml']);
  assert.deepEqual([...parsed.named], ['seekwide']);
  // Bare CR ends a line too.
  assert.deepEqual(parseRobotsTxt('User-agent: *\rDisallow: /x').groups.get('*')?.rules, [{ pattern: '/x', allow: false }]);
});

test('groups of one agent are merged, and an agent without a group follows *', () => {
  const parsed = parseRobotsTxt('User-agent: seekwide\nDisallow: /one\nUser-agent: *\nDisallow: /star\nCrawl-delay: 2\nUser-agent: seekwide\nDisallow: /two\n');
  assert.deepEqual(groupFor(parsed, ['Seekwide'])?.rules.map((rule) => rule.pattern), ['/one', '/two']);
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
