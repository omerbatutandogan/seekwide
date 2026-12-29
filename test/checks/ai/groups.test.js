import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildContext, runChecks } from '../../../plugin/server/src/checks/engine.js';
import { checks } from '../../../plugin/server/src/checks/ai/index.js';
import { GROUP_ROLES, aiRobots } from '../../../plugin/server/src/crawl/ai-robots.js';
import { loadRobots } from '../../../plugin/server/src/net/robots.js';
import { SITE, makeCrawl, makePage } from '../../helpers/factories.js';
import { AI_BOTS, verifiedBots } from '../../../plugin/server/src/util/ai-bots.js';
import { fetchResult } from '../../net/fake-fetch.js';

/** The report clips every evidence string at this length (`EVIDENCE_MAX` in report/findings.js). */
const REPORT_EVIDENCE_MAX = 300;

/** @import { AiRobots } from '../../../plugin/server/src/types.js' */

const NOW = '2026-11-28T00:00:00.000Z';
const OWN = 'ai.robots.own_group_drops_general_rules';
const UNLISTED = 'ai.robots.unlisted_token';

/** The general group of the example: a shop that closes its admin, its cart and its internal search. */
const SHOP = 'User-agent: *\nDisallow: /admin/\nDisallow: /sepet/\nDisallow: /arama/\n\n';

/**
 * What the crawl records for a robots.txt file.
 * @param {string} text
 * @returns {Promise<AiRobots>}
 */
async function recorded(text, pages = [makePage()]) {
  const robots = await loadRobots(SITE, { fetch: async (url) => fetchResult(url, { text }) });
  return /** @type {AiRobots} */ (await aiRobots(robots, SITE, pages));
}

/** @param {AiRobots} ai */
const audit = (ai, pages = [makePage()]) => runChecks(checks, buildContext(makeCrawl({ pages, ai_robots: ai })), { modules: ['ai'], detectedAt: NOW });

/** @param {ReturnType<typeof audit>} result @param {string} id */
const stat = (result, id) => {
  const found = result.checks.find((entry) => entry.id === id);
  if (!found) throw new Error(`no stat for ${id}`);
  return found.status === 'skipped' ? 'skipped' : [found.applicable, found.failed];
};
/** @param {ReturnType<typeof audit>} result @param {string} id */
const findings = (result, id) => result.findings.filter((finding) => finding.check_id === id);

test(`${OWN}: a GPTBot group with "Allow: /" leaves out the shop's three Disallow rules, as information`, async () => {
  const result = audit(await recorded(`${SHOP}User-agent: GPTBot\nAllow: /\n`));
  assert.deepEqual(stat(result, OWN), [1, 1]);
  const [finding] = findings(result, OWN);
  assert.equal(finding.severity, 'info');
  assert.equal(finding.confidence, 'confirmed');
  assert.equal(finding.selector, 'GPTBot');
  assert.equal(finding.url, `${SITE}/robots.txt`);
  assert.deepEqual(finding.evidence.observed, {
    crawler: 'GPTBot', vendor: 'OpenAI', group: 'own', general_disallows: 3, left_out: 3, patterns: ['/admin/', '/sepet/', '/arama/'],
    robots_txt: `${SITE}/robots.txt`, robots_binding: 'documented',
    sources: ['https://www.rfc-editor.org/rfc/rfc9309.html#section-2.2.1', 'https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec'],
  });
  assert.equal(finding.evidence.expected, 'Information only');
  assert.equal(String(finding.evidence.detail), 'These Disallow rules of the general group are not in GPTBot\'s group, so at least one path each matches is open to it under robots.txt: it obeys only its own group, not the general one (RFC 9309; Google).');
  assert.doesNotMatch(`${checks.find((check) => check.id === OWN)?.description} ${finding.evidence.detail} ${finding.recommendation}`, /these paths|paths are open/i, 'a listed rule is not a path');
  assert.match(String(finding.evidence.limit), /CDN or firewall/);
  assert.match(finding.recommendation, /repeat the general group's Disallow lines in its group/);
  assert.equal(finding.doc_ref, 'https://www.rfc-editor.org/rfc/rfc9309.html#section-2.2.1');
});

test(`${OWN}: AI crawlers in one group that repeats the Disallow lines pass`, async () => {
  const result = audit(await recorded(`${SHOP}User-agent: GPTBot\nUser-agent: ClaudeBot\nUser-agent: Claude-SearchBot\nDisallow: /admin/\nDisallow: /sepet/\nDisallow: /arama/\n`));
  assert.deepEqual(stat(result, OWN), [3, 0]);
  assert.deepEqual(findings(result, OWN), []);
});

test(`${OWN}: not applicable without an own group, without a general Disallow, or when the general group closes the site`, async () => {
  assert.deepEqual(stat(audit(await recorded(SHOP)), OWN), [0, 0], 'every crawler follows the general group');
  assert.deepEqual(stat(audit(await recorded('User-agent: *\nAllow: /\n\nUser-agent: GPTBot\nAllow: /\n')), OWN), [0, 0], 'nothing to leave out');
  assert.deepEqual(stat(audit(await recorded('User-agent: *\nDisallow: /\n\nUser-agent: GPTBot\nAllow: /\n')), OWN), [0, 0], 'a group of its own is how one crawler is let in');
  assert.deepEqual(stat(audit(await recorded(`${SHOP}User-agent: Bingbot\nAllow: /\n`)), OWN), [0, 0], 'a search engine\'s crawler is not compared');
});

test(`${OWN}: for a fetcher whose vendor says robots.txt may not apply, the finding says so and does not promise the rule keeps it out`, async () => {
  const result = audit(await recorded(`${SHOP}User-agent: Perplexity-User\nUser-agent: ChatGPT-User\nUser-agent: Claude-User\nAllow: /\n`));
  const bySelector = new Map(findings(result, OWN).map((finding) => [finding.selector, finding]));
  for (const [token, binding] of [['Perplexity-User', 'ignores'], ['ChatGPT-User', 'may_ignore']]) {
    const finding = bySelector.get(token);
    assert.equal(/** @type {any} */ (finding?.evidence.observed).robots_binding, binding, token);
    assert.match(String(finding?.evidence.detail), /^These Disallow rules of the general group .* under robots\.txt: .* Its vendor says it may not follow robots\.txt: a rule alone does not keep it out\.$/, token);
    assert.match(String(finding?.recommendation), /Where the vendor says a fetcher may not follow robots\.txt, a rule alone does not keep it out/);
  }
  const claude = bySelector.get('Claude-User');
  assert.equal(/** @type {any} */ (claude?.evidence.observed).robots_binding, 'obeys', 'Anthropic says its bots honour robots.txt');
  assert.doesNotMatch(String(claude?.evidence.detail), /does not keep it out/);
});

test(`${OWN}: every detail it can give fits in the report's 300 characters, for every compared crawler of the data, with one rule or several`, async () => {
  const compared = AI_BOTS.filter((bot) => GROUP_ROLES.has(bot.role));
  const own = `${compared.map((bot) => `User-agent: ${bot.token}`).join('\n')}\nAllow: /\n`;
  let longest = 0;
  for (const general of ['User-agent: *\nDisallow: /admin/\n\n', SHOP]) {
    const result = audit(await recorded(`${general}${own}`));
    assert.equal(findings(result, OWN).length, verifiedBots((bot) => GROUP_ROLES.has(bot.role)).length);
    for (const finding of findings(result, OWN)) {
      const detail = String(finding.evidence.detail);
      longest = Math.max(longest, detail.length);
      assert.ok(detail.length <= REPORT_EVIDENCE_MAX, `${finding.selector}: ${detail.length} characters`);
    }
  }
  assert.ok(longest > 250, 'the longest token and the fetcher caveat were among them');
});

test('ai.access.search_bot_blocked: a crawler named before a Crawl-delay shares the rules below it (RFC 9309 2.2.4)', async () => {
  const id = 'ai.access.search_bot_blocked';
  const shared = audit(await recorded('User-agent: Claude-SearchBot\nCrawl-delay: 5\n\nUser-agent: ExampleBot\nDisallow: /\n'));
  assert.deepEqual(findings(shared, id).map((finding) => finding.selector), ['Claude-SearchBot']);
  // Removing the rule would let ExampleBot in as well, so the advice begins with the way that does not.
  assert.match(findings(shared, id)[0].recommendation, /To let the crawler in, add a group with its token and "Allow: \/", or remove the rule that disallows it if it is not meant for another crawler\./);
  const added = audit(await recorded('User-agent: Claude-SearchBot\nCrawl-delay: 5\n\nUser-agent: ExampleBot\nDisallow: /\n\nUser-agent: Claude-SearchBot\nAllow: /\n'));
  assert.deepEqual(findings(added, id), [], 'the group the advice asks for lets it in');
  const own = audit(await recorded('User-agent: Claude-SearchBot\nAllow: /\nCrawl-delay: 5\n\nUser-agent: ExampleBot\nDisallow: /\n'));
  assert.deepEqual(findings(own, id), [], 'a rule of its own ends the run, so the Disallow is another group\'s');
});

test('ai.access.search_bot_partial: a crawler leaves the group of another by a group of its own, not by a second one', async () => {
  const pages = [makePage(), makePage({ url: `${SITE}/blog/post` })];
  /** @param {string} text */
  const partial = async (text) => findings(audit(await recorded(text, pages), pages), 'ai.access.search_bot_partial');
  const shared = 'User-agent: Bingbot\nCrawl-delay: 5\n\nUser-agent: BadBot\nDisallow: /blog/\n';
  const [finding] = await partial(shared);
  assert.deepEqual([finding.url, /** @type {any} */ (finding.evidence.observed).crawlers], [`${SITE}/blog/post`, ['Bingbot']]);
  assert.match(finding.recommendation, /^Remove the rules that disallow these pages\. If another crawler needs them, take the named crawlers out of its group and give them their own: groups that name the same crawler count as one\. /);
  assert.equal((await partial(`${shared}\nUser-agent: Bingbot\nAllow: /\n`)).length, 1, 'the rule of the shared group still counts for it');

  const divided = 'User-agent: Bingbot\nCrawl-delay: 5\nAllow: /\n\nUser-agent: BadBot\nDisallow: /blog/\n';
  assert.deepEqual(await partial(divided), []);
  const badBot = await loadRobots(SITE, { fetch: async (url) => fetchResult(url, { text: divided }), productToken: 'BadBot' });
  assert.equal(badBot.isAllowed(`${SITE}/blog/post`), false, 'BadBot stays out');
});

test('a record whose new fields break the bounds the crawl writes skips both checks through ai_groups and never throws', async () => {
  const good = await recorded(`${SHOP}User-agent: GPTBot\nAllow: /\n`);
  /** @type {any[]} */
  const broken = [
    { ...good, dropped_rules: { GPTBot: null } },
    { ...good, dropped_rules: { OldBot: { total: 3, patterns: ['/admin/'] } } },
    { ...good, dropped_rules: { GPTBot: { total: -1, patterns: [] } } },
    { ...good, dropped_rules: { GPTBot: { total: 1, patterns: ['/a', '/b'] } } },
    { ...good, dropped_rules: { GPTBot: { total: 3, patterns: [`/${'x'.repeat(300)}`] } } },
    { ...good, unlisted_tokens: ['anthropic-ai', 'anthropic-ai'] },
    { ...good, unlisted_tokens: ['GPTBot'] },
  ];
  for (const record of broken) {
    const result = audit(record);
    for (const id of [OWN, UNLISTED]) assert.equal(stat(result, id), 'skipped', JSON.stringify(record.dropped_rules));
  }
});

test(`${UNLISTED}: anthropic-ai and Claude-Web, in any letter case, are two information findings; the listed tokens none`, async () => {
  const result = audit(await recorded('User-agent: ANTHROPIC-AI\nUser-agent: claude-web\nDisallow: /\n'));
  assert.deepEqual(findings(result, UNLISTED).map((finding) => [finding.selector, finding.severity, finding.confidence]).sort(), [['Claude-Web', 'info', 'likely'], ['anthropic-ai', 'info', 'likely']]);
  const first = findings(result, UNLISTED).find((finding) => finding.selector === 'anthropic-ai');
  assert.ok(first);
  assert.deepEqual(first.evidence.observed, {
    token: 'anthropic-ai', vendor: 'Anthropic', listed: ['ClaudeBot', 'Claude-User', 'Claude-SearchBot'], robots_txt: `${SITE}/robots.txt`,
    source: 'https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler', last_verified: '2026-11-29',
  });
  assert.match(String(first.evidence.detail), /describes the three robots it uses, ClaudeBot, Claude-User and Claude-SearchBot, and does not name this token/);
  assert.doesNotMatch(`${first.evidence.detail} ${first.recommendation}`, /retired|deprecated|no effect/i);
  assert.deepEqual(stat(audit(await recorded('User-agent: ClaudeBot\nUser-agent: Claude-User\nUser-agent: Claude-SearchBot\nDisallow: /\n')), UNLISTED), [0, 0]);
});

test('a crawl made before rule set 0.2.5 skips both checks with the reason; one without ai_robots gives that reason alone', async () => {
  const { general_disallows: _a, general_disallows_truncated: _b, general_blocks_site: _c, dropped_rules: _d, unlisted_tokens: _e, ...old } = await recorded(`${SHOP}User-agent: GPTBot\nAllow: /\n`);
  const result = audit(old);
  for (const id of [OWN, UNLISTED]) {
    const entry = result.checks.find((check) => check.id === id);
    assert.equal(entry?.status, 'skipped');
    assert.equal(entry?.skip_reason, 'Needs how the AI crawlers\' own robots.txt groups compare with the general group. This crawl was made before rule set 0.2.5 and did not record it. Crawl the site again.');
  }
  const none = runChecks(checks, buildContext(makeCrawl({ pages: [makePage()] })), { modules: ['ai'], detectedAt: NOW });
  assert.equal(none.checks.find((check) => check.id === OWN)?.skip_reason, 'Needs what robots.txt tells AI crawlers. This crawl did not record it (crawls made before rule set 0.2.0 do not). Crawl the site again.');
});

test('the two checks have weight 0: the ai module\'s count is the same whether they find something or are skipped', async () => {
  const ai = await recorded(`${SHOP}User-agent: GPTBot\nUser-agent: anthropic-ai\nAllow: /\n`);
  const { general_disallows: _a, general_disallows_truncated: _b, general_blocks_site: _c, dropped_rules: _d, unlisted_tokens: _e, ...old } = ai;
  const now = audit(ai);
  assert.ok(findings(now, OWN).length === 1 && findings(now, UNLISTED).length === 1);
  const before = audit(old).modules.ai;
  assert.deepEqual([now.modules.ai.score, now.modules.ai.count, now.modules.ai.note], [before.score, before.count, before.note]);
  for (const id of [OWN, UNLISTED]) {
    const check = checks.find((entry) => entry.id === id);
    assert.deepEqual([check?.severity, check?.weight, check?.last_verified, check?.requires], ['info', 0, '2026-11-28', ['ai_robots', 'ai_groups']]);
  }
});
