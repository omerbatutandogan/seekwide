import assert from 'node:assert/strict';
import { test } from 'node:test';

import { GROUP_ROLES, MAX_AI_PAGES, MAX_DROPPED_LISTED, aiRobots, groupsRecorded } from '../../plugin/server/src/crawl/ai-robots.js';
import { MAX_GENERAL_DISALLOWS, loadRobots } from '../../plugin/server/src/net/robots.js';
import { AI_BOTS } from '../../plugin/server/src/util/ai-bots.js';
import { SITE, makePage } from '../helpers/factories.js';
import { assertWithin, cpuNow } from '../helpers/timing.js';
import { fetchResult } from '../net/fake-fetch.js';

/** @param {string} text */
const robotsOf = (text) => loadRobots(SITE, { fetch: async (url) => fetchResult(url, { text }) });

test('every known crawler is asked about the start page with its own token and its fallbacks', async () => {
  const robots = await robotsOf('User-agent: Googlebot\nDisallow: /\n\nUser-agent: *\nAllow: /\n');
  const ai = await aiRobots(robots, SITE, [makePage()]);
  assert.ok(ai);
  assert.deepEqual(ai.agents.Applebot, { allowed: false, group: 'fallback' }, 'Applebot follows the Googlebot rules');
  assert.deepEqual(ai.agents.GPTBot, { allowed: true, group: 'star' });
  assert.equal(ai.agents.__usage_ai_training, undefined);
  assert.deepEqual(ai.policy, { group: 'none', allowed: null });
});

test('pages a counted crawler may not read are listed, for the first html pages of the site only', async () => {
  const robots = await robotsOf('User-agent: PerplexityBot\nDisallow: /docs/\n\nUser-agent: OAI-SearchBot\nDisallow: /\n');
  const pages = [makePage(), makePage({ url: `${SITE}/docs/a` }), makePage({ url: 'https://sub.example.test/docs/b' })];
  const ai = await aiRobots(robots, SITE, pages);
  assert.deepEqual(ai?.blocked_pages, { PerplexityBot: [`${SITE}/docs/a`] }, 'OAI-SearchBot is blocked everywhere, so it is not partial');
  assert.equal(ai?.pages_asked, 2);
  const many = Array.from({ length: MAX_AI_PAGES + 50 }, (_, i) => makePage({ url: `${SITE}/docs/${i}` }));
  assert.equal((await aiRobots(robots, SITE, [makePage(), ...many]))?.pages_asked, MAX_AI_PAGES);
});

test('nothing is recorded without a start page on the file\'s origin', async () => {
  const robots = await robotsOf('User-agent: *\nAllow: /\n');
  assert.equal(await aiRobots(robots, SITE, []), null);
  assert.equal(await aiRobots(robots, SITE, [makePage({ url: 'https://other.test/' })]), null);
});

test('a hostile robots.txt of many wildcard rules stays bounded', async () => {
  const rules = Array.from({ length: 4000 }, (_, i) => `Disallow: /*a*b*c*d*${i}*`).join('\n');
  const robots = await robotsOf(`User-agent: *\n${rules}\n`);
  const pages = Array.from({ length: MAX_AI_PAGES }, (_, i) => makePage({ url: `${SITE}/${'a'.repeat(60)}/${i}` }));
  const started = cpuNow();
  await aiRobots(robots, SITE, pages);
  assertWithin(cpuNow() - started, 15_000, 'a robots.txt of 4000 wildcard rules');
});

test('a robots.txt that refused this crawler (418, 403, 401) leaves AI access unknown; 404 and 410 mean no file', async () => {
  for (const status of [418, 403, 401]) {
    const refused = await loadRobots(SITE, { fetch: async (url) => fetchResult(url, { status, text: 'User-agent: GPTBot\nDisallow: /\n' }) });
    assert.equal(refused.summary.status, 'missing', 'the crawler itself reads it as no file (RFC 9309)');
    assert.equal(await aiRobots(refused, SITE, [makePage()]), null, `HTTP ${status}`);
  }
  for (const status of [404, 410]) {
    const absent = await loadRobots(SITE, { fetch: async (url) => fetchResult(url, { status }) });
    assert.equal((await aiRobots(absent, SITE, [makePage()]))?.agents.GPTBot.allowed, true, `HTTP ${status}`);
  }
});

/** The general group of the example: a shop that closes its admin, its cart and its internal search. */
const SHOP = 'User-agent: *\nDisallow: /admin/\nDisallow: /sepet/\nDisallow: /arama/\n\n';

test('a group added to let GPTBot in leaves out the general group\'s rules; AI crawlers in one group that repeats them leave out none', async () => {
  const opened = await aiRobots(await robotsOf(`${SHOP}User-agent: GPTBot\nAllow: /\n`), SITE, [makePage()]);
  assert.ok(opened);
  assert.deepEqual([opened.general_disallows, opened.general_disallows_truncated, opened.general_blocks_site], [3, false, false]);
  assert.deepEqual(opened.dropped_rules, { GPTBot: { total: 3, patterns: ['/admin/', '/sepet/', '/arama/'] } }, 'only crawlers with a group of their own have an entry');
  assert.ok(groupsRecorded(opened));

  const corrected = await aiRobots(await robotsOf(`${SHOP}User-agent: GPTBot\nUser-agent: ClaudeBot\nUser-agent: PerplexityBot\nDisallow: /admin/\nDisallow: /sepet/\nDisallow: /arama/\n`), SITE, [makePage()]);
  assert.deepEqual(corrected?.dropped_rules, {
    GPTBot: { total: 0, patterns: [] }, ClaudeBot: { total: 0, patterns: [] }, PerplexityBot: { total: 0, patterns: [] },
  });
});

test('only crawlers of role search, training or user are compared; a token named without a rule is', async () => {
  const ai = await aiRobots(await robotsOf(`${SHOP}User-agent: Bingbot\nUser-agent: Google-Extended\nUser-agent: Claude-User\nAllow: /\n\nUser-agent: CCBot\n`), SITE, [makePage()]);
  assert.deepEqual(Object.keys(ai?.dropped_rules ?? {}).sort(), ['CCBot', 'Claude-User'], 'not Bingbot (mixed) or Google-Extended (control)');
  assert.equal(ai?.dropped_rules?.CCBot.total, 3);
});

test('the patterns listed are clipped and capped, and the total counts them all', async () => {
  const many = Array.from({ length: 30 }, (_, i) => `Disallow: /p${i}/`).join('\n');
  const long = `/${'x'.repeat(400)}`;
  const ai = await aiRobots(await robotsOf(`User-agent: *\nDisallow: ${long}\n${many}\n\nUser-agent: GPTBot\nAllow: /\n`), SITE, [makePage()]);
  const entry = ai?.dropped_rules?.GPTBot;
  assert.equal(entry?.total, 31);
  assert.equal(entry?.patterns.length, MAX_DROPPED_LISTED);
  assert.equal(entry?.patterns[0].length, 200);
  assert.ok(entry?.patterns[0].endsWith('…'));
});

test('the unlisted tokens a User-agent line names are recorded as the data file spells them, in its order', async () => {
  const ai = await aiRobots(await robotsOf('User-agent: claude-web\nDisallow: /\n\nUser-agent: ANTHROPIC-AI\nUser-agent: ClaudeBot\nDisallow: /\n'), SITE, [makePage()]);
  assert.deepEqual(ai?.unlisted_tokens, ['anthropic-ai', 'Claude-Web']);
  const listed = await aiRobots(await robotsOf('User-agent: ClaudeBot\nUser-agent: Claude-User\nUser-agent: Claude-SearchBot\nDisallow: /\n'), SITE, [makePage()]);
  assert.deepEqual(listed?.unlisted_tokens, []);
  const absent = await aiRobots(await loadRobots(SITE, { fetch: async (url) => fetchResult(url, { status: 404 }) }), SITE, [makePage()]);
  assert.deepEqual([absent?.general_disallows, absent?.dropped_rules, absent?.unlisted_tokens], [0, {}, []], 'no file, nothing to compare');
});

test('groupsRecorded is false for a record made before rule set 0.2.5 or one whose new fields lack their form', async () => {
  const ai = /** @type {import('../../plugin/server/src/types.js').AiRobots} */ (await aiRobots(await robotsOf(`${SHOP}User-agent: GPTBot\nAllow: /\n`), SITE, [makePage()]));
  const { general_disallows: _a, general_disallows_truncated: _b, general_blocks_site: _c, dropped_rules: _d, unlisted_tokens: _e, ...old } = ai;
  assert.equal(groupsRecorded(old), false);
  assert.equal(groupsRecorded({ ...ai, general_disallows: -1 }), false);
  assert.equal(groupsRecorded({ ...ai, general_disallows: 1.5 }), false);
  assert.equal(groupsRecorded({ ...ai, dropped_rules: /** @type {any} */ ({ GPTBot: { total: '3', patterns: [] } }) }), false);
  assert.equal(groupsRecorded({ ...ai, unlisted_tokens: /** @type {any} */ ([1]) }), false);
});

test('groupsRecorded holds a record to the bounds aiRobots writes, and never throws', async () => {
  const ai = /** @type {import('../../plugin/server/src/types.js').AiRobots} */ (await aiRobots(await robotsOf(`${SHOP}User-agent: GPTBot\nAllow: /\n`), SITE, [makePage()]));
  assert.equal(groupsRecorded(ai), true);
  const entry = (/** @type {any} */ value) => ({ ...ai, dropped_rules: { GPTBot: value } });
  /** @type {[string, any][]} */
  const broken = [
    ['more patterns examined than the cap', { ...ai, general_disallows: MAX_GENERAL_DISALLOWS + 1 }],
    ['an entry that is null', entry(null)],
    ['a negative total', entry({ total: -1, patterns: [] })],
    ['a total above the patterns examined', entry({ total: 4, patterns: [] })],
    ['more patterns than the total', entry({ total: 1, patterns: ['/a', '/b'] })],
    ['more patterns than are listed', { ...ai, general_disallows: 30, dropped_rules: { GPTBot: { total: 30, patterns: Array.from({ length: MAX_DROPPED_LISTED + 1 }, (_, i) => `/p${i}`) } } }],
    ['a pattern longer than a clipped one', entry({ total: 1, patterns: [`/${'x'.repeat(200)}`] })],
    ['an entry for a token the data does not compare', { ...ai, dropped_rules: { Bingbot: { total: 0, patterns: [] } } }],
    ['an entry for an unknown token', { ...ai, dropped_rules: { OldBot: { total: 0, patterns: [] } } }],
    ['an unlisted token that is not in the data', { ...ai, unlisted_tokens: ['ClaudeBot'] }],
    ['an unlisted token twice', { ...ai, unlisted_tokens: ['Claude-Web', 'Claude-Web'] }],
  ];
  for (const [what, record] of broken) assert.equal(groupsRecorded(record), false, what);
});

test('crawlers that share one group share the work: a large shared group costs about what one crawler\'s does', async () => {
  // A 500 KiB-class file: 200 long Disallow patterns in *, and one group of 10,000 wildcard rules naming every compared crawler.
  const tokens = AI_BOTS.filter((bot) => GROUP_ROLES.has(bot.role)).map((bot) => bot.token);
  const star = Array.from({ length: 200 }, (_, i) => `Disallow: /${'a'.repeat(1000)}*b${i}`).join('\n');
  const own = Array.from({ length: 10_000 }, (_, i) => `Disallow: /*a*a*a*z${i}`).join('\n');
  const text = `User-agent: *\n${star}\n\n${tokens.map((token) => `User-agent: ${token}`).join('\n')}\n${own}\n`;
  const robots = await robotsOf(text);
  let started = cpuNow();
  await robots.generalGroup().dropped([[tokens[0]]]);
  const one = cpuNow() - started;
  started = cpuNow();
  const ai = await aiRobots(robots, SITE, [makePage()]);
  const all = cpuNow() - started;
  assert.equal(Object.keys(ai?.dropped_rules ?? {}).length, tokens.length);
  assert.ok(tokens.length >= 15, 'the test names many crawlers');
  // Worked out per crawler, the cost would be about tokens.length times one question; sharing makes it about 1.5 times.
  assertWithin(all, 8 * one + 300, `${tokens.length} crawlers (${Math.round(one)} ms for one)`);
});

test('the counted crawlers share the work for the pages, each with a small group of its own', async () => {
  const tokens = AI_BOTS.filter((bot) => bot.counted).map((bot) => bot.token);
  const names = tokens.map((token) => `User-agent: ${token}`);
  const large = Array.from({ length: 10_000 }, (_, i) => `Disallow: /*a*a*a*z${i}`);
  const robots = await robotsOf([...names, ...large, ...names.map((name, i) => `${name}\nDisallow: /own${i}`)].join('\n'));
  const pages = Array.from({ length: MAX_AI_PAGES - 2 }, (_, i) => makePage({ url: `${SITE}/${'a'.repeat(1000)}/${i}` }));
  pages.push(makePage({ url: `${SITE}/own1` }), makePage({ url: `${SITE}/aaaz7` }));
  let started = cpuNow();
  for (const page of pages) robots.allowsAgents(page.url, [tokens[0]]);
  const one = cpuNow() - started;
  started = cpuNow();
  const ai = await aiRobots(robots, SITE, pages);
  // As much as one crawler's questions here; six times as much when the crawlers are asked one after the other.
  assertWithin(cpuNow() - started, 3 * one + 100, `${tokens.length} crawlers and ${pages.length} pages (${Math.round(one)} ms for one)`);
  assert.deepEqual(ai?.blocked_pages, Object.fromEntries(tokens.map((token, i) => [token, i === 1 ? [`${SITE}/aaaz7`, `${SITE}/own1`] : [`${SITE}/aaaz7`]])));
  assert.deepEqual(Object.keys(ai?.blocked_pages ?? {}), tokens, 'in the order of the data file');
});
