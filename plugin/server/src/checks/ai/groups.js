// How the AI crawlers' own robots.txt groups stand to the rest of the file
// (ai module): a group that names a crawler replaces the general group for it
// instead of adding to it, and tokens a vendor's page does not list. Read from
// `crawl.ai_robots`, which the crawl worked out from the file it had anyway.
// Pure.

/** @import { CheckDef, CheckResult } from '../../types.js' */

import { GROUP_ROLES } from '../../crawl/ai-robots.js';
import { AI_UNLISTED, verifiedBots } from '../../util/ai-bots.js';
import { AI, DOCS, ROBOTS_ONLY } from './helpers.js';

/** The date RFC 9309, Google's robots.txt page and Anthropic's crawler page were read for these checks. */
const GROUPS_VERIFIED = '2026-11-28';
/** What a vendor's page may say of a fetcher that makes a rule in robots.txt not enough to keep it out. */
const NOT_BOUND = new Set(['may_ignore', 'ignores']);

/** @type {CheckDef} */
const ownGroupDropsGeneralRules = {
  ...AI,
  last_verified: GROUPS_VERIFIED,
  id: 'ai.robots.own_group_drops_general_rules',
  title: 'An AI crawler\'s own robots.txt group leaves out rules of the general group',
  description:
    'Compares the Disallow rules of the general "User-agent: *" group with the group of each AI search crawler, training crawler and fetcher that acts for a user that has a group of its own. A crawler obeys only the group that names it, and the general group is not combined with it (RFC 9309; Google), so a group such as "User-agent: GPTBot" with "Allow: /" also lifts, for that crawler, every Disallow rule of the general group. Each of the first 200 Disallow rules of the general group is tried with two paths it matches, and counts as left out when the crawler\'s group allows one of them that the rule closes in the general group; a group that keeps both paths closed but not other paths of the rule is not seen. Not a unit when the general group closes the whole site: a group of its own is then how a site lets one crawler in. Information only.',
  severity: 'info',
  weight: 0,
  impact: 2,
  effort: 1,
  confidence: 'confirmed',
  scope: 'site',
  requires: ['ai_robots', 'ai_groups'],
  doc_ref: DOCS.RFC_9309,
  recommendation: 'If what these rules close is to stay closed to the crawler, repeat the general group\'s Disallow lines in its group (several User-agent lines can share one group), or remove its group so that it follows the general one. If opening it is intended, nothing needs to change. Where the vendor says a fetcher may not follow robots.txt, a rule alone does not keep it out.',
  run(ctx) {
    const ai = ctx.crawl.ai_robots;
    const dropped = ai?.dropped_rules;
    if (!ai || !dropped || !ai.general_disallows || ai.general_blocks_site) return [];
    const url = ctx.crawl.robots.url;
    return verifiedBots((bot) => GROUP_ROLES.has(bot.role) && Object.hasOwn(dropped, bot.token)).map((bot) => {
      const { total, patterns } = dropped[bot.token];
      if (total === 0) return /** @type {CheckResult} */ ({ status: 'pass', url, selector: bot.token });
      return {
        status: 'fail', url, selector: bot.token,
        evidence: {
          observed: {
            crawler: bot.token, vendor: bot.vendor, group: ai.agents[bot.token]?.group ?? 'own',
            general_disallows: ai.general_disallows, ...(ai.general_disallows_truncated ? { general_disallows_truncated: true } : {}),
            left_out: total, patterns, robots_txt: url, robots_binding: bot.robots, sources: [DOCS.RFC_9309, DOCS.GOOGLE_ROBOTS_SPEC],
          },
          expected: 'Information only',
          // At most 300 characters for every crawler of the data, so the report's clip (EVIDENCE_MAX) never cuts it.
          detail: `${total === 1 ? 'This Disallow rule' : 'These Disallow rules'} of the general group ${total === 1 ? 'is' : 'are'} not in ${bot.token}'s group, so at least one path ${total === 1 ? 'it matches' : 'each matches'} is open to it under robots.txt: it obeys only its own group, not the general one (RFC 9309; Google).${NOT_BOUND.has(bot.robots) ? ' Its vendor says it may not follow robots.txt: a rule alone does not keep it out.' : ''}`,
          limit: ROBOTS_ONLY,
        },
      };
    });
  },
};

/** @type {CheckDef} */
const unlistedToken = {
  ...AI,
  last_verified: GROUPS_VERIFIED,
  id: 'ai.robots.unlisted_token',
  title: 'robots.txt names an AI crawler token its vendor\'s page does not list',
  description:
    'Lists each User-agent token of robots.txt that robots.txt files name for an AI vendor but that the vendor\'s own crawler page does not list: anthropic-ai and Claude-Web, where Anthropic\'s page describes the three robots it uses, ClaudeBot, Claude-User and Claude-SearchBot. A group that names only such tokens names none of the vendor\'s crawlers. Information only.',
  severity: 'info',
  weight: 0,
  impact: 1,
  effort: 1,
  confidence: 'likely',
  scope: 'site',
  requires: ['ai_robots', 'ai_groups'],
  doc_ref: DOCS.ANTHROPIC_BOTS,
  recommendation: 'If the rule is meant for the vendor\'s crawlers, name the ones its page lists (for Anthropic: ClaudeBot for training, Claude-SearchBot for search, Claude-User for a user\'s request). Whether a crawler reads a group for a name its vendor does not list is not documented.',
  run(ctx) {
    const tokens = ctx.crawl.ai_robots?.unlisted_tokens;
    if (!tokens) return [];
    const url = ctx.crawl.robots.url;
    return AI_UNLISTED.filter((row) => tokens.includes(row.token)).map((row) => ({
      status: /** @type {const} */ ('fail'), url, selector: row.token,
      evidence: {
        observed: { token: row.token, vendor: row.vendor, listed: [...row.listed], robots_txt: url, source: row.source, last_verified: row.last_verified },
        expected: 'Information only',
        detail: row.says,
      },
    }));
  },
};

export const groupChecks = [ownGroupDropsGeneralRules, unlistedToken];
