import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createDecider } from '../../plugin/server/src/net/robots-match.js';
import { parseRobotsTxt } from '../../plugin/server/src/net/robots-parse.js';
import { MAX_GENERAL_DISALLOWS, loadRobots } from '../../plugin/server/src/net/robots.js';
import { assertWithin, cpuNow } from '../helpers/timing.js';
import { fakeFetch } from './fake-fetch.js';

/** @import { RobotsGroup } from '../../plugin/server/src/net/robots-parse.js' */

const IMAGE = ['Googlebot-Image', 'Googlebot'];
const ORIGIN = 'https://cdn.test';

/** @param {string} text */
async function robots(text) {
  const { fetch } = fakeFetch({ [`${ORIGIN}/robots.txt`]: { text } });
  return loadRobots(ORIGIN, { fetch });
}

test('a crawler with several tokens follows the group of its most specific token, else the next, else *', async () => {
  const own = await robots('User-agent: *\nDisallow: /\n\nUser-agent: Googlebot\nDisallow: /private/\n\nUser-agent: Googlebot-Image\nDisallow: /photos/\n');
  assert.equal(own.allowsAgents(`${ORIGIN}/photos/a.jpg`, IMAGE), false);
  assert.equal(own.allowsAgents(`${ORIGIN}/private/a.jpg`, IMAGE), true, 'only the googlebot-image group applies');
  assert.equal(own.allowsAgents(`${ORIGIN}/private/a.jpg`, ['Googlebot']), false);

  const fallback = await robots('User-agent: *\nDisallow: /\n\nUser-agent: Googlebot\nDisallow: /private/\n');
  assert.equal(fallback.allowsAgents(`${ORIGIN}/private/a.jpg`, IMAGE), false, 'without its own group Googlebot-Image follows the googlebot group');
  assert.equal(fallback.allowsAgents(`${ORIGIN}/photos/a.jpg`, IMAGE), true, 'and not the * group');

  const star = await robots('User-agent: *\nDisallow: /wp-content/\n');
  assert.equal(star.allowsAgents(`${ORIGIN}/wp-content/a.jpg`, IMAGE), false);
  assert.equal(star.allowsAgents(`${ORIGIN}/a.jpg`, IMAGE), true);
  assert.equal(star.allowsAgents('https://other.test/wp-content/a.jpg', IMAGE), true, 'another origin is not governed by this file');
});

test('a group that names the crawler and has no rule allows it everything, as RFC 9309 says (review finding 8)', async () => {
  const empty = await robots('User-agent: *\nDisallow: /\n\nUser-agent: Googlebot-Image\n');
  assert.equal(empty.allowsAgents(`${ORIGIN}/a.jpg`, IMAGE), true);
  assert.equal(empty.allowsAgents(`${ORIGIN}/a.jpg`, ['Googlebot']), false);
  // Consecutive user-agent lines form one group, blank lines or not: Googlebot-Image shares the rules of *.
  const shared = await robots('User-agent: Googlebot-Image\n\nUser-agent: *\nDisallow: /\n');
  assert.equal(shared.allowsAgents(`${ORIGIN}/a.jpg`, IMAGE), false);
});

test('the crawler\'s own answer is unchanged by the other agents\' groups', async () => {
  const file = await robots('User-agent: Googlebot-Image\nDisallow: /\n\nUser-agent: *\nAllow: /\n');
  assert.equal(file.isAllowed(`${ORIGIN}/a.jpg`), true);
  assert.equal(file.allowsAgents(`${ORIGIN}/a.jpg`, IMAGE), false);
});

test('a missing robots.txt allows every agent, and one that cannot be read allows none on its origin', async () => {
  const missing = await loadRobots(ORIGIN, { fetch: fakeFetch({ [`${ORIGIN}/robots.txt`]: { status: 404 } }).fetch });
  assert.equal(missing.allowsAgents(`${ORIGIN}/a.jpg`, IMAGE), true);
  const down = await loadRobots(ORIGIN, { fetch: fakeFetch({ [`${ORIGIN}/robots.txt`]: { status: 503 } }).fetch });
  assert.equal(down.allowsAgents(`${ORIGIN}/a.jpg`, IMAGE), false);
  assert.equal(down.allowsAgents('https://other.test/a.jpg', IMAGE), true);
});

const GENERAL = 'User-agent: *\nDisallow: /admin/\nDisallow: /cart/\nDisallow: /search\n\n';

/** @param {string} text @param {string[]} agents */
async function dropped(text, agents) {
  return (await (await robots(text)).generalGroup().dropped([agents]))[0];
}

test('generalGroup: a crawler\'s own group leaves open the general Disallow rules it does not keep closed (RFC 9309 2.2.1)', async () => {
  assert.deepEqual(await dropped(`${GENERAL}User-agent: GPTBot\nAllow: /\n`, ['GPTBot']), ['/admin/', '/cart/', '/search'], 'only Allow: / drops them all');
  assert.deepEqual(await dropped(`${GENERAL}User-agent: GPTBot\nDisallow: /admin/\nDisallow: /cart/\nDisallow: /search\n`, ['GPTBot']), [], 'repeating them drops none');
  assert.deepEqual(await dropped(`${GENERAL}User-agent: GPTBot\nDisallow: /\n`, ['GPTBot']), [], 'Disallow: / drops none');
  assert.deepEqual(await dropped(`${GENERAL}User-agent: GPTBot\nDisallow: /admin\nDisallow: /cart/\n`, ['GPTBot']), ['/search'], 'a parent path covers a child path');
  assert.deepEqual(await dropped(`${GENERAL}User-agent: GPTBot\nDisallow: /admin/users\n`, ['GPTBot']), ['/admin/', '/cart/', '/search'], 'a child path does not cover its parent');
  assert.deepEqual(await dropped(`${GENERAL}User-agent: gptbot/1.1\nAllow: /\n`, ['GPTBot']), ['/admin/', '/cart/', '/search'], 'tokens match without case or version');
  assert.equal(await dropped(`${GENERAL}User-agent: GPTBot\nAllow: /\n`, ['ClaudeBot']), null, 'a crawler that follows * has nothing to compare');
  assert.equal(await dropped(`${GENERAL}User-agent: Googlebot\nAllow: /\n`, ['Applebot', 'Googlebot']), null, 'nor one that follows a fallback group');
});

test('generalGroup: wildcards and $ are matched, and an Allow of the general group that wins closes nothing', async () => {
  const wild = 'User-agent: *\nDisallow: /*.pdf$\nDisallow: /*?sort=\n\n';
  assert.deepEqual(await dropped(`${wild}User-agent: ClaudeBot\nDisallow: /*.pdf$\n`, ['ClaudeBot']), ['/*?sort='], 'the same pattern keeps it closed');
  assert.deepEqual(await dropped(`${wild}User-agent: ClaudeBot\nDisallow: /\n`, ['ClaudeBot']), []);
  assert.deepEqual(await dropped(`${wild}User-agent: ClaudeBot\nDisallow: /*?\nDisallow: /*.pdf\n`, ['ClaudeBot']), [], 'broader patterns cover both');
  assert.deepEqual(await dropped(`${wild}User-agent: ClaudeBot\nDisallow: /*.pdf$x\n`, ['ClaudeBot']), ['/*.pdf$', '/*?sort='], 'a $ that does not end the pattern is a character');
  // Disallow /blog and Allow /blog match the same paths and a tie goes to Allow, so /blog closes nothing. Allow /tmp/public$ wins only for
  // /tmp/public itself: the general group still disallows /tmp/public/a, which GPTBot's group allows.
  const allowed = 'User-agent: *\nDisallow: /blog\nAllow: /blog\nDisallow: /tmp\nAllow: /tmp/public$\nDisallow: /tmp/public\n\n';
  const file = await robots(`${allowed}User-agent: GPTBot\nAllow: /\n`);
  assert.equal(file.allowsAgents(`${ORIGIN}/tmp/public/a`, ['ClaudeBot']), false, 'the general group closes /tmp/public/a');
  assert.deepEqual(await file.generalGroup().dropped([['GPTBot']]), [['/tmp', '/tmp/public']]);
  assert.equal(file.generalGroup().disallows, 3, 'all three Disallow patterns were examined');
});

test('generalGroup: a Disallow that the general group\'s own Allow beats closes nothing, even where another Disallow closes a longer path', async () => {
  // Allow: /blog ties with Disallow: /blog and wins (RFC 9309 2.2.2: the least restrictive rule on a tie), so that rule closes nothing;
  // /blogx, closed by its own rule, is what GPTBot's group opens.
  const file = await robots('User-agent: *\nDisallow: /blog\nAllow: /blog\nDisallow: /blogx\n\nUser-agent: GPTBot\nAllow: /\n');
  assert.equal(file.allowsAgents(`${ORIGIN}/blog/a`, ['ClaudeBot']), true, 'the general group leaves /blog/a open');
  assert.equal(file.allowsAgents(`${ORIGIN}/blogx/a`, ['ClaudeBot']), false);
  assert.deepEqual(await file.generalGroup().dropped([['GPTBot']]), [['/blogx']]);
  assert.equal(file.generalGroup().disallows, 2, 'both patterns were tried; the count includes one that closes nothing');
});

test('generalGroup: a pattern too long for any URL is neither tried nor counted', async () => {
  const file = await robots(`User-agent: *\nDisallow: /${'a'.repeat(2100)}\nDisallow: /b\n\nUser-agent: GPTBot\nAllow: /\n`);
  assert.equal(file.generalGroup().disallows, 1);
  assert.deepEqual(await file.generalGroup().dropped([['GPTBot']]), [['/b']]);
});

test('generalGroup: a longer Allow of the general group that covers only the shortest path of a Disallow does not hide it', async () => {
  // The general group closes every path but the home page (and every /shop… path but /shop); GPTBot's own group opens them all.
  const home = await robots('User-agent: *\nAllow: /$\nDisallow: /\n\nUser-agent: GPTBot\nAllow: /\n');
  assert.equal(home.allowsAgents(`${ORIGIN}/page`, ['ClaudeBot']), false);
  assert.equal(home.allowsAgents(`${ORIGIN}/page`, ['GPTBot']), true);
  assert.deepEqual(await home.generalGroup().dropped([['GPTBot']]), [['/']]);
  const shop = await robots('User-agent: *\nDisallow: /shop\nAllow: /shop$\n\nUser-agent: GPTBot\nAllow: /\n');
  assert.equal(shop.allowsAgents(`${ORIGIN}/shop/cart`, ['ClaudeBot']), false);
  assert.deepEqual(await shop.generalGroup().dropped([['GPTBot']]), [['/shop']]);
});

test('generalGroup: a pattern that starts with * is compared as the crawl enforces it; one that starts with neither / nor * matches no path', async () => {
  const text = 'User-agent: *\nDisallow: *.pdf\nDisallow: *?sort=\nDisallow: private\n\nUser-agent: GPTBot\nAllow: /\n';
  const file = await robots(text);
  assert.equal(file.allowsAgents(`${ORIGIN}/files/a.pdf`, ['ClaudeBot']), false, 'the crawl\'s matcher enforces *.pdf');
  assert.equal(file.allowsAgents(`${ORIGIN}/private`, ['ClaudeBot']), true, 'and "private" matches no path');
  assert.deepEqual(await file.generalGroup().dropped([['GPTBot']]), [['*.pdf', '*?sort=']]);
  assert.equal(file.generalGroup().disallows, 2, '"private" is not counted');
  assert.deepEqual(await dropped(`${text}\nUser-agent: ClaudeBot\nDisallow: /*.pdf\nDisallow: /*?sort=\n`, ['ClaudeBot']), [], 'the same rules with a leading / keep them closed');
});

test('generalGroup: a group that keeps one path of a pattern closed and another open leaves the pattern out', async () => {
  // GPTBot's Disallow: /? closes /?sort=, not /a?sort=, which the general group's /*?sort= closes.
  const query = await robots('User-agent: *\nDisallow: /*?sort=\n\nUser-agent: GPTBot\nDisallow: /?\n');
  assert.equal(query.allowsAgents(`${ORIGIN}/a?sort=1`, ['GPTBot']), true);
  assert.deepEqual(await query.generalGroup().dropped([['GPTBot']]), [['/*?sort=']]);
  // GPTBot's Disallow: /admin/ keeps /admin/users closed but not /admin.html, which the general group's /admin closes.
  const admin = await robots('User-agent: *\nDisallow: /admin\n\nUser-agent: GPTBot\nDisallow: /admin/\n');
  assert.equal(admin.allowsAgents(`${ORIGIN}/admin.html`, ['GPTBot']), true);
  assert.deepEqual(await admin.generalGroup().dropped([['GPTBot']]), [['/admin']]);
});

test('generalGroup: a token named without a rule drops everything, and User-agent lines can share one group', async () => {
  assert.deepEqual(await dropped(`${GENERAL}User-agent: GPTBot\n`, ['GPTBot']), ['/admin/', '/cart/', '/search'], 'named: allowed everything');
  const shared = `${GENERAL}User-agent: GPTBot\nUser-agent: ClaudeBot\nUser-agent: PerplexityBot\nDisallow: /admin/\nDisallow: /cart/\nDisallow: /search\n`;
  for (const token of ['GPTBot', 'ClaudeBot', 'PerplexityBot']) assert.deepEqual(await dropped(shared, [token]), [], token);
  assert.deepEqual(await dropped('User-agent: *\nUser-agent: GPTBot\nDisallow: /admin/\n', ['GPTBot']), [], 'a crawler named in the general group itself keeps its rules');
});

test('generalGroup: no general group, one that closes the site, and the cap on the patterns examined', async () => {
  const none = (await robots('User-agent: GPTBot\nAllow: /\n')).generalGroup();
  assert.deepEqual([none.disallows, none.truncated, none.closesSite, await none.dropped([['GPTBot']])], [0, false, false, [[]]]);
  const closed = (await robots('User-agent: *\nDisallow: /\n\nUser-agent: GPTBot\nAllow: /\n')).generalGroup();
  assert.deepEqual([closed.disallows, closed.closesSite, await closed.dropped([['GPTBot']])], [1, true, [['/']]]);
  const rules = Array.from({ length: MAX_GENERAL_DISALLOWS + 50 }, (_, i) => `Disallow: /p${i}\nDisallow: /p${i}`).join('\n');
  const capped = (await robots(`User-agent: *\n${rules}\n\nUser-agent: GPTBot\nAllow: /\n`)).generalGroup();
  assert.equal(capped.disallows, MAX_GENERAL_DISALLOWS, 'distinct patterns, the first 200');
  assert.equal(capped.truncated, true);
  assert.equal((await capped.dropped([['GPTBot']]))[0]?.length, MAX_GENERAL_DISALLOWS);
  const exact = Array.from({ length: MAX_GENERAL_DISALLOWS }, (_, i) => `Disallow: /p${i}`).join('\n');
  assert.equal((await robots(`User-agent: *\n${exact}\n`)).generalGroup().truncated, false);
  const missing = await loadRobots(ORIGIN, { fetch: fakeFetch({ [`${ORIGIN}/robots.txt`]: { status: 404 } }).fetch });
  assert.deepEqual([missing.generalGroup().disallows, await missing.generalGroup().dropped([['GPTBot']])], [0, [null]]);
});

test('generalGroup stays bounded for a large file of wildcard rules in both groups', async () => {
  const star = Array.from({ length: 3000 }, (_, i) => `Disallow: /${'a'.repeat(40)}*b*c*${i}`).join('\n');
  const own = Array.from({ length: 3000 }, (_, i) => `Disallow: /*a*a*a*z${i}`).join('\n');
  const file = await robots(`User-agent: *\n${star}\n\nUser-agent: GPTBot\nUser-agent: ClaudeBot\n${own}\n`);
  const started = cpuNow();
  await file.generalGroup().dropped([['GPTBot'], ['ClaudeBot']]);
  assertWithin(cpuNow() - started, 15_000, 'generalGroup and two dropped lists for 6000 wildcard rules');
});

test('generalGroup: crawlers in one large group share the work even when each also has a small group of its own', async () => {
  const crawlers = Array.from({ length: 20 }, (_, i) => [`bot${i}`]);
  const names = crawlers.map(([token]) => `User-agent: ${token}`);
  const star = Array.from({ length: 100 }, (_, i) => `Disallow: /${'a'.repeat(1000)}*b${i}`);
  const large = Array.from({ length: 10_000 }, (_, i) => `Disallow: /*a*a*a*z${i}`);
  // Every second crawler keeps the first pattern closed, so the answers differ too.
  const own = names.map((name, i) => `${name}\n${i % 2 === 0 ? `Allow: /own${i}` : star[0]}`);
  const general = (await robots(['User-agent: *', ...star, ...names, ...large, ...own].join('\n'))).generalGroup();
  let started = cpuNow();
  await general.dropped([crawlers[0]]);
  const one = cpuNow() - started;
  started = cpuNow();
  const answers = await general.dropped(crawlers);
  // 1.2 times one crawler's here; 20 times when each crawler's rules are searched again.
  assertWithin(cpuNow() - started, 5 * one + 200, `${crawlers.length} crawlers (${Math.round(one)} ms for one)`);
  assert.deepEqual(answers.map((patterns) => patterns?.length), crawlers.map((_, i) => (i % 2 === 0 ? 100 : 99)));
});

/**
 * The groups as read before rule set 0.3.9, when a Crawl-delay ended a run of User-agent lines as a rule does.
 * @param {string} text
 */
function groupsBefore(text) {
  /** @type {Map<string, RobotsGroup>} */
  const groups = new Map();
  /** @type {string[]} */
  let agents = [];
  let ended = true;
  for (const line of text.split('\n')) {
    const [name, value] = line.split(/: ?/);
    if (name === 'User-agent') {
      agents = ended ? [value] : [...agents, value];
      ended = false;
    }
    if (!['Allow', 'Disallow', 'Crawl-delay'].includes(name)) continue;
    ended = true;
    for (const agent of agents) {
      const group = groups.get(agent) ?? { rules: [] };
      groups.set(agent, group);
      if (name !== 'Crawl-delay' && value !== '') group.rules.push([{ pattern: value, allow: name === 'Allow' }]);
      if (name === 'Crawl-delay' && !Number.isNaN(Number(value))) group.crawlDelay = Number(value);
    }
  }
  return groups;
}

test('generated files: a Crawl-delay that no longer ends a group changes nobody\'s delay and opens an address only by an Allow', () => {
  const agentLines = ['User-agent: seekwide', 'User-agent: *', 'User-agent: other'];
  const lines = [
    ...agentLines, ...agentLines, 'Crawl-delay: 3', 'Crawl-delay: 7', 'Crawl-delay:', 'Crawl-delay: soon', 'Disallow: /', 'Disallow: /a', 'Disallow: /a/b', 'Disallow:',
    'Allow: /a', 'Allow: /a/b', 'Allow:', 'Sitemap: https://cdn.test/s.xml', 'Host: cdn.test', '# a comment', '',
  ];
  let state = 20261225;
  /** @param {number} below */
  const next = (below) => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * below);
  };
  let closed = 0;
  let opened = 0;
  for (let round = 0; round < 5000; round += 1) {
    const text = Array.from({ length: 4 + next(8) }, () => lines[next(lines.length)]).join('\n');
    const before = groupsBefore(text);
    const { groups } = parseRobotsTxt(text);
    const decide = createDecider();
    assert.deepEqual([...groups.keys()].sort(), [...before.keys()].sort(), text);
    for (const [agent, group] of groups) {
      const old = /** @type {RobotsGroup} */ (before.get(agent));
      assert.equal(group.crawlDelay, old.crawlDelay, `the delay of ${agent} in\n${text}`);
      for (const path of ['/', '/a', '/a/b', '/a/b/c', '/z']) {
        const was = decide(old, path)?.allow ?? true;
        const decides = decide(group, path);
        if (was && decides?.allow === false) closed += 1;
        if (was || decides?.allow === false) continue;
        opened += 1;
        assert.equal(decides?.allow, true, `${path} for ${agent} in\n${text}`);
      }
    }
  }
  assert.ok(closed > 100 && opened > 0, `both kinds are among the files: ${closed} closed, ${opened} opened`);
});
