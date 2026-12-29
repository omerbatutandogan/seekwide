// What the site's robots.txt, as read during the crawl, tells the AI crawlers
// of server/data/ai-bots.json (ai module). Nothing is requested for it: the
// crawl has the file anyway. Pure apart from asking the loaded robots.txt.

/** @import { AiRobots, PageRecord } from '../types.js' */
/** @import { loadRobots } from '../net/robots.js' */

import { readContentSignal, readContentUsage } from '../net/ai-prefs.js';
import { nextTurn } from '../net/polite.js';
import { MAX_GENERAL_DISALLOWS } from '../net/robots.js';
import { AI_BOTS, AI_UNLISTED, POLICY_TOKEN, agentChain } from '../util/ai-bots.js';
import { clip } from '../util/strings.js';
import { originOf } from '../util/url.js';

/** Pages whose access is asked for the counted AI search crawlers: each page costs a pass over the rules of the file. */
export const MAX_AI_PAGES = 200;
/** Pages listed per crawler. */
const MAX_LISTED = 200;
/** Characters of a preference value or a robots.txt pattern kept for the evidence. */
const VALUE_CHARS = 200;
/** Patterns of the general group listed per crawler whose own group leaves them open. */
export const MAX_DROPPED_LISTED = 20;
/** The roles whose own robots.txt group is compared with the general group: crawlers and fetchers, not a search engine's crawler or a token no crawler sends. */
export const GROUP_ROLES = new Set(['search', 'training', 'user']);
/** The tokens `dropped_rules` may have an entry for, and the tokens `unlisted_tokens` may name. */
const COMPARED_TOKENS = new Set(AI_BOTS.filter((bot) => GROUP_ROLES.has(bot.role)).map((bot) => bot.token));
const UNLISTED_TOKENS = new Set(AI_UNLISTED.map((row) => row.token));
/** The group kinds that mean the file has a `User-agent` line for the token itself. */
const OWN_KINDS = new Set(['own', 'named']);
/** Recorded as `CrawlResult.ai_robots_error` when reading robots.txt for AI crawlers threw; the crawl itself is not affected. */
export const AI_ROBOTS_FAILED = 'What robots.txt tells AI crawlers could not be worked out because of an internal error. The rest of the crawl is not affected.';

/**
 * Why a crawl has no `ai_robots`, in words for a skipped check, or null when it has one.
 * @param {import('../types.js').CrawlResult} crawl
 * @returns {string|null}
 */
export function aiRobotsReason(crawl) {
  if (crawl.ai_robots) return null;
  if (typeof crawl.ai_robots_error === 'string') return AI_ROBOTS_FAILED;
  if (crawl.robots.status === 'unreachable') return 'Needs what robots.txt tells AI crawlers. robots.txt could not be read.';
  if (!robotsKnown(crawl.robots)) {
    return `Needs what robots.txt tells AI crawlers. robots.txt answered HTTP ${crawl.robots.http_status} to Seekwide's crawler instead of the file, so it is not known; the real crawlers may get the file.`;
  }
  if (crawl.pages.length === 0) return 'Needs what robots.txt tells AI crawlers. No page of the site was recorded.';
  return 'Needs what robots.txt tells AI crawlers. This crawl did not record it (crawls made before rule set 0.2.0 do not). Crawl the site again.';
}

/** The answers that say a site has no robots.txt. Any other 4xx, or too many redirects, may be a refusal of this crawler. */
const ABSENT = new Set([404, 410]);

/**
 * Whether the crawl knows what robots.txt says to other crawlers: the file was
 * read, or the site said it has none (404 or 410). A robots.txt that answered
 * another 4xx (401, 403, 418…) or redirected too often counts as absent for
 * the crawler itself (RFC 9309), but such an answer can be a refusal of this
 * crawler alone, while a real AI crawler gets the file.
 * @param {{status: string, http_status: number}} summary
 * @returns {boolean}
 */
export function robotsKnown(summary) {
  return summary.status === 'ok' || (summary.status === 'missing' && ABSENT.has(summary.http_status));
}

/**
 * What robots.txt says about every AI crawler of the data file at the start
 * page's final URL, and about the counted search crawlers on the first
 * `MAX_AI_PAGES` html pages of the site's origin.
 *
 * Guarantees: `agents` has an entry for every row but the shared preference
 * token, with `allowed` from `allowsAgents` (the bot's own group, then its
 * fallbacks, then `*`; RFC 9309) and the group that decided it. `policy` reads
 * the `__usage_ai-training` group alone: a `User-agent: *` group never stands
 * for it (draft-kelley-aipref-training-preference-signal-00). `blocked_pages`
 * lists, for each counted crawler that may read the start page, the pages
 * among those asked that it may not read (sorted, at most 200). The
 * `Content-Usage` and `Content-Signal` values are read with `net/ai-prefs.js`
 * and kept clipped. `dropped_rules` has an entry for each crawler of role
 * search, training or user whose group is its own ('own') or that the file
 * names without a rule ('named'), with the Disallow patterns of the `*` group
 * that group leaves out (`generalGroup`, at most 20 listed, clipped);
 * `unlisted_tokens` the `unlisted` tokens of the data file that a `User-agent`
 * line names. Null when no start page was recorded, the start page is
 * on another origin than the file, or robots.txt answered something that may
 * be a refusal of this crawler (`robotsKnown`). Other work runs between two
 * pages and two compared patterns; `pages` must not change until this resolves.
 * @param {Awaited<ReturnType<typeof loadRobots>>} robots  The robots.txt of `origin`.
 * @param {string} origin
 * @param {PageRecord[]} pages  The crawl's records, in crawl order.
 * @returns {Promise<AiRobots|null>}
 */
export async function aiRobots(robots, origin, pages) {
  const start = pages[0]?.final_url;
  if (start === undefined || originOf(start) !== origin || !robotsKnown(robots.summary)) return null;
  /** @type {AiRobots['agents']} */
  const agents = {};
  for (const bot of AI_BOTS) {
    if (bot.role === 'policy') continue;
    const chain = agentChain(bot);
    agents[bot.token] = { allowed: robots.allowsAgents(start, chain), group: robots.agentGroup(chain) };
  }
  const policy = robots.preference(POLICY_TOKEN);
  const asked = pages.filter((page) => page.status === 200 && page.is_html && originOf(page.url) === origin).slice(0, MAX_AI_PAGES);
  const readers = AI_BOTS.filter((bot) => bot.counted && agents[bot.token]?.allowed)
    .map((bot) => ({ token: bot.token, chain: agentChain(bot), blocked: /** @type {string[]} */ ([]) }));
  // Page by page, not crawler by crawler: all questions about one page together cost one pass over the rules (net/robots.js).
  for (const { url } of asked) {
    await nextTurn();
    for (const { chain, blocked } of readers) if (!robots.allowsAgents(url, chain)) blocked.push(url);
  }
  /** @type {Record<string, string[]>} */
  const blockedPages = {};
  for (const { token, blocked } of readers) if (blocked.length > 0) blockedPages[token] = blocked.sort().slice(0, MAX_LISTED);
  const general = robots.generalGroup();
  const compared = AI_BOTS.filter((bot) => GROUP_ROLES.has(bot.role));
  /** @type {NonNullable<AiRobots['dropped_rules']>} */
  const droppedRules = {};
  for (const [index, dropped] of (await general.dropped(compared.map(agentChain))).entries()) {
    if (dropped !== null) droppedRules[compared[index].token] = { total: dropped.length, patterns: dropped.slice(0, MAX_DROPPED_LISTED).map((pattern) => clip(pattern, VALUE_CHARS)) };
  }
  const { preferences } = robots;
  return {
    url: start,
    status: robots.summary.status,
    agents,
    policy: { group: policy.group, allowed: policy.allows(start) },
    pages_asked: asked.length,
    blocked_pages: blockedPages,
    content_usage: preferences.content_usage.map((value) => {
      const read = readContentUsage(value);
      return { value: clip(value, VALUE_CHARS), valid: read.valid, problem: read.problem, values: read.values };
    }),
    content_signal: preferences.content_signal.map((value) => {
      const read = readContentSignal(value);
      return { value: clip(value, VALUE_CHARS), valid: read.valid, problem: read.problem, values: read.values };
    }),
    preference_lines: preferences.lines,
    general_disallows: general.disallows,
    general_disallows_truncated: general.truncated,
    general_blocks_site: general.closesSite,
    dropped_rules: droppedRules,
    unlisted_tokens: AI_UNLISTED.filter((row) => OWN_KINDS.has(robots.agentGroup([row.token]))).map((row) => row.token),
  };
}

/**
 * Whether a crawl's `ai_robots` carries how the AI crawlers' own groups compare
 * with the general group (rule set 0.2.5 and later), in the form and within the
 * bounds `aiRobots` writes: counts from 0 to `MAX_GENERAL_DISALLOWS`, a total no
 * larger than the patterns examined, at most `MAX_DROPPED_LISTED` patterns and
 * no more than the total, each no longer than `VALUE_CHARS`, entries only for
 * compared crawlers of the data file, and only its `unlisted` tokens, once each.
 * Never throws on any value.
 * @param {AiRobots} ai
 * @returns {boolean}
 */
export function groupsRecorded(ai) {
  const { general_disallows: examined, dropped_rules: dropped, unlisted_tokens: unlisted } = ai;
  if (!isCount(examined, MAX_GENERAL_DISALLOWS) || typeof ai.general_disallows_truncated !== 'boolean' || typeof ai.general_blocks_site !== 'boolean') return false;
  if (typeof dropped !== 'object' || dropped === null || Array.isArray(dropped)) return false;
  for (const [token, entry] of Object.entries(dropped)) {
    if (!COMPARED_TOKENS.has(token) || typeof entry !== 'object' || entry === null || !isCount(entry.total, /** @type {number} */ (examined))) return false;
    const { patterns } = entry;
    if (!Array.isArray(patterns) || patterns.length > Math.min(MAX_DROPPED_LISTED, entry.total)) return false;
    if (!patterns.every((pattern) => typeof pattern === 'string' && pattern.length <= VALUE_CHARS)) return false;
  }
  return Array.isArray(unlisted) && new Set(unlisted).size === unlisted.length
    && unlisted.every((token) => typeof token === 'string' && UNLISTED_TOKENS.has(token));
}

/**
 * @param {unknown} value
 * @param {number} max
 * @returns {value is number}
 */
const isCount = (value, max) => Number.isSafeInteger(value) && /** @type {number} */ (value) >= 0 && /** @type {number} */ (value) <= max;
