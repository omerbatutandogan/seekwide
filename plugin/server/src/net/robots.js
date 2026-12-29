// robots.txt loading and evaluation for one origin.

import { PRODUCT_TOKEN } from '../config.js';
import { MAX_URL_LENGTH, normalizeEscapes, normalizeUrl, originOf } from '../util/url.js';
import { followRedirects, nextTurn } from './polite.js';
import { TOO_LONG, createDecider, rulePath } from './robots-match.js';
import { agentToken, groupFor, parseRobotsTxt } from './robots-parse.js';
import { safeFetch } from './safe-fetch.js';

/** @import { RobotsSummary } from '../types.js' */
/**
 * @typedef {'own'|'fallback'|'named'|'star'|'none'} AgentGroup
 * @typedef {{content_usage: string[], content_signal: string[], lines: number}} RobotsPreferences
 * @typedef {{group: 'rules'|'empty'|'none', allows: (url: string) => boolean|null}} PreferenceGroup
 * @typedef {{disallows: number, truncated: boolean, closesSite: boolean, dropped: (crawlers: string[][]) => Promise<(string[]|null)[]>}} GeneralGroup
 * @typedef {{parsed: ParsedRobots, decide: ReturnType<typeof createDecider>}} RobotsFile  A file as read, and what answers for all its groups.
 */
/** What a file that was not read says about agents and preferences: nothing. */
const NO_PREFERENCES = Object.freeze({ content_usage: [], content_signal: [], lines: 0 });
/** What a file that was not read says about its general group: it has none. */
const NO_GENERAL = Object.freeze({
  disallows: 0, truncated: false, closesSite: false, dropped: async (/** @type {string[][]} */ crawlers) => crawlers.map(() => null),
});
/** Distinct Disallow patterns of the `*` group that `generalGroup` compares with other groups: each is tried with two paths, and a path costs a pass over the rules. */
export const MAX_GENERAL_DISALLOWS = 200;
/** @import { ParsedRobots } from './robots-parse.js' */

/** Google and RFC 9309 read at least 500 KiB of a robots.txt file; rules after that are ignored. */
const MAX_ROBOTS_BYTES = 500 * 1024;
/**
 * `Sitemap` values read from one file. A crawl lists at most 100 sitemap files (sitemap.js), and what is read is kept as long as
 * the file is: the 40,000 short values of a 500 KiB file on a long host name held 11 MB.
 */
const MAX_SITEMAP_VALUES = 1000;
const PROBE_PATH = '/seekwide-probe-path';
/** RFC 9309 2.3.1.2 and Google: follow at least five redirects, then treat the file as absent. */
const MAX_ROBOTS_REDIRECTS = 5;

/**
 * Whether a crawler with these product tokens (most specific first) may fetch
 * a URL of the file's origin: the group of the first token that has one
 * decides, else the `*` group. A token that is named in a group without any
 * rule is passed over, which is how the crawler reads the file for itself since
 * version 0.1.0; for another crawler such a token is allowed everything
 * (`groupKind`, 'named').
 * @param {RobotsFile} file
 * @param {string[]} agents
 * @param {string} url
 * @param {boolean} [notCompared]  The answer for an address too long to be compared with the rules (`TOO_LONG`).
 * @returns {boolean}
 */
function allowed({ parsed, decide }, agents, url, notCompared = false) {
  const rule = decide(groupFor(parsed, agents), rulePath(url));
  return rule === TOO_LONG ? notCompared : rule?.allow ?? true;
}

/**
 * Which group a crawler with these product tokens (most specific first)
 * follows: its own token's ('own'), a later token's ('fallback'), none because
 * the file names a token without giving it a rule ('named', allowed
 * everything), `*` ('star'), or no group at all ('none').
 * @param {ParsedRobots} parsed
 * @param {string[]} agents
 * @returns {AgentGroup}
 */
function groupKind(parsed, agents) {
  for (const [index, agent] of agents.entries()) {
    const token = agentToken(agent);
    if (parsed.groups.has(token)) return index === 0 ? 'own' : 'fallback';
    if (parsed.named.has(token)) return 'named';
  }
  return parsed.groups.has('*') ? 'star' : 'none';
}

/**
 * What the file says about a preference token such as `__usage_ai-training`
 * (draft-kelley-aipref-training-preference-signal-00): only a group that names
 * the token applies, never `*`. 'rules' when the group has an `Allow` or
 * `Disallow` line, 'empty' when the file names the token without one, 'none'
 * when it does not name it. `allows(url)` is null unless the group has rules.
 * @param {RobotsFile} file
 * @param {string} token
 * @returns {PreferenceGroup}
 */
function preferenceGroup({ parsed, decide }, token) {
  const key = agentToken(token);
  const group = parsed.groups.get(key);
  if (group !== undefined && group.rules.length > 0) return { group: 'rules', allows: (url) => decide(group, rulePath(url))?.allow ?? true };
  return { group: parsed.named.has(key) ? 'empty' : 'none', allows: () => null };
}

/**
 * The paths a Disallow pattern is tried with, read as `compileRule` reads it
 * (escapes decoded, a final `$` anchors): the shortest path it matches (each
 * `*` removed) and a longer one (each `*` replaced by `x`, and `x` appended
 * when no `$` ends it). A pattern that starts with `*` is read as if a `/`
 * stood before it, which matches the same paths. A path longer than any URL
 * the crawler keeps (`MAX_URL_LENGTH`) is left out, since no URL could match
 * it. Null when no path is left: the pattern starts with neither `/` nor `*`
 * (it matches no path) or both paths are too long.
 * @param {string} pattern  A stored pattern.
 * @returns {string[]|null}
 */
function probePaths(pattern) {
  const normalized = normalizeEscapes(pattern);
  if (!normalized.startsWith('/') && !normalized.startsWith('*')) return null;
  const rooted = normalized.startsWith('*') ? `/${normalized}` : normalized;
  const anchored = rooted.endsWith('$');
  const body = anchored ? rooted.slice(0, -1) : rooted;
  const paths = [body.replaceAll('*', ''), `${body.replaceAll('*', 'x')}${anchored ? '' : 'x'}`];
  const kept = [...new Set(paths)].filter((path) => path.length <= MAX_URL_LENGTH);
  return kept.length > 0 ? kept : null;
}

/**
 * The `*` group's Disallow rules, compared with the group another crawler
 * follows instead: a crawler obeys only the group that names it, and the `*`
 * group is not combined with it (RFC 9309 2.2.1).
 *
 * The first `MAX_GENERAL_DISALLOWS` distinct Disallow patterns of the `*`
 * group that can be tried (`probePaths` gives them a path: they start with `/`
 * or `*` and are not too long) are examined (`disallows`, which counts every
 * pattern tried, one that closes nothing included; `truncated` when it has
 * more). Each is tried with two paths it matches; a path is closed by the
 * pattern when the pattern itself beats the `*` group's Allow rules there (an
 * Allow as long or longer wins), not when another Disallow of the group closes
 * it, and a pattern that closes none of its paths is never dropped.
 *
 * `dropped(crawlers)` answers for all crawlers at once, each given by its
 * product tokens: null unless the crawler follows a group of its own token
 * ('own') or the file names a token without a rule ('named', allowed
 * everything); otherwise it lists, in file order, the examined patterns for
 * which that group allows at least one path the pattern closes. Two paths
 * sample a pattern: a group that closes both and leaves other paths of the
 * pattern open is not seen. All crawlers are asked about one path before the
 * next, so they share what was found for it, whether their groups are the same
 * or only have rules in common: the cost is at most the examined patterns × 2
 * paths × one pass over the `*` group's Allow rules and one over the rules of
 * the file, with paths no longer than a URL. Other work runs between two paths.
 * @param {RobotsFile} file
 * @param {boolean} closesSite  The `*` group disallows the whole site (`disallowsAll`).
 * @returns {GeneralGroup}
 */
function generalGroupOf({ parsed, decide }, closesSite) {
  const general = parsed.groups.get('*')?.rules ?? [];
  /** @type {Map<string, string[]>} */
  const examined = new Map();
  let truncated = false;
  for (const rule of general.flat()) {
    if (rule.allow || examined.has(rule.pattern)) continue;
    const paths = probePaths(rule.pattern);
    if (paths === null) continue;
    if (examined.size === MAX_GENERAL_DISALLOWS) {
      truncated = true;
      break;
    }
    examined.set(rule.pattern, paths);
  }
  return {
    disallows: examined.size,
    truncated,
    closesSite,
    dropped: async (crawlers) => {
      const opened = crawlers.map((agents) => {
        const kind = groupKind(parsed, agents);
        // A token named without a rule has no group: nothing decides, so every path is allowed.
        return kind === 'own' || kind === 'named' ? { group: parsed.groups.get(agentToken(agents[0])) ?? null, patterns: /** @type {string[]} */ ([]) } : null;
      });
      const compared = opened.filter((crawler) => crawler !== null);
      if (compared.length > 0) {
        const generalAllows = { rules: general.map((list) => list.filter((rule) => rule.allow)) };
        for (const [pattern, paths] of examined) {
          for (const path of paths) {
            await nextTurn();
            // Precedence goes by the length of the stored pattern, and a tie to Allow (robots-match.js `decidingRule`).
            if ((decide(generalAllows, path)?.length ?? -1) >= pattern.length) continue;
            for (const { group, patterns } of compared) {
              if (patterns.at(-1) !== pattern && (decide(group, path)?.allow ?? true)) patterns.push(pattern);
            }
          }
        }
      }
      return opened.map((crawler) => crawler?.patterns ?? null);
    },
  };
}

/**
 * @param {(url: string) => boolean} allows
 * @param {string} origin
 * @returns {boolean}
 */
function disallowsAll(allows, origin) {
  return !allows(`${origin}/`) && !allows(`${origin}${PROBE_PATH}`);
}

/**
 * Load and parse `<origin>/robots.txt`.
 *
 * Guarantees: `isAllowed` answers true for every URL on another origin; for
 * this origin it follows the rules for `productToken` when the file was read
 * ('ok'), allows everything when the file is absent ('missing', a 4xx other
 * than 429), and allows nothing when the file could not be read
 * ('unreachable': 429, 5xx, another status, a redirect without a valid
 * http(s) Location, or a network error). An address longer than
 * `MAX_URL_LENGTH`, to which only a redirect can lead, counts as disallowed when
 * comparing it with the rules would take too long (robots-match.js, `createDecider`).
 * `summary.sitemaps` holds the addresses of the first `MAX_SITEMAP_VALUES`
 * `Sitemap` values, without those longer than `MAX_URL_LENGTH`.
 *
 * Redirects are followed by hand, one `fetch` call with `maxRedirects: 0` per
 * hop, so the caller's pacing applies to every hop. More than five redirects,
 * or a loop, means 'missing' (RFC 9309 2.3.1.2). Whatever URL the file came
 * from, its rules apply to `siteOrigin`. `http_status` is the last status received.
 * `refusedRedirect` is the address a redirect led to when that request was
 * refused as an address that may not be contacted (`blocked_address`), so a
 * caller can say why the file could not be read; null otherwise.
 * `allowsAgents(url, agents)` answers the same question for another crawler,
 * given its product tokens most specific first (`["Googlebot-Image",
 * "Googlebot"]`): the group of the first token that has one, else `*`. An
 * address too long to be compared is not said to be disallowed for it.
 *
 * @param {string} siteOrigin  for example "https://example.com"
 * @param {{fetch?: typeof safeFetch, fetchOptions?: Parameters<typeof safeFetch>[1], productToken?: string}} [options]
 * `agentGroup(agents)` says which group they follow (`own`, `fallback`, `named`, `star`, `none`); `preference(token)` reads
 * the group of a preference token such as `__usage_ai-training`, which `*` never stands for; `preferences` holds the file's
 * first `Content-Usage` and `Content-Signal` values (robots-parse.js). `generalGroup()` compares the `*` group's Disallow
 * rules with the group a crawler follows instead (`generalGroupOf`): how many were examined, whether the `*` group closes the
 * whole site (`summary.disallows_all`), and `dropped(crawlers)`, for each crawler the examined patterns its own group, or a
 * token named without a rule, leaves out (it allows a path the pattern closes, of the two tried per pattern). A file that was not
 * read names no group and no preference, and has no general group.
 * What is asked about one path after the other costs one pass over the file's rules per path, however many crawlers are asked
 * (`createDecider`); so a caller with many paths and many crawlers asks path by path.
 * @returns {Promise<{summary: RobotsSummary, isAllowed: (url: string) => boolean, refusedRedirect: string|null,
 *   allowsAgents: (url: string, agents: string[]) => boolean, agentGroup: (agents: string[]) => AgentGroup,
 *   preference: (token: string) => PreferenceGroup, preferences: RobotsPreferences, generalGroup: () => GeneralGroup}>}
 */
export async function loadRobots(siteOrigin, options = {}) {
  const origin = typeof siteOrigin === 'string' ? originOf(siteOrigin) : null;
  if (origin === null || origin === 'null') throw new TypeError(`loadRobots needs an http(s) origin, got ${String(siteOrigin)}`);
  const { fetch = safeFetch, fetchOptions = {}, productToken = PRODUCT_TOKEN } = options;
  const url = `${origin}/robots.txt`;

  const maxBytes = Math.min(fetchOptions.maxBytes ?? MAX_ROBOTS_BYTES, MAX_ROBOTS_BYTES);
  const requestOptions = {
    ...fetchOptions,
    method: /** @type {const} */ ('GET'),
    maxBytes,
    maxRedirects: 0,
    headers: { ...fetchOptions.headers, accept: 'text/plain,*/*;q=0.5' },
  };
  const chain = await followRedirects(url, { maxHops: MAX_ROBOTS_REDIRECTS, request: (target) => fetch(target, requestOptions) });
  if (chain.kind === 'stopped' || chain.kind === 'unsent') throw new TypeError('loadRobots: a robots.txt request must be sent');
  const current = chain.url;
  const { result } = chain;
  // A loop, or more than five redirects, means the file is absent; a redirect without a usable Location is a failure.
  const gaveUp = chain.kind === 'loop' || chain.kind === 'too_many';

  /** @type {RobotsSummary} */
  const summary = {
    status: 'unreachable',
    http_status: result.status,
    url,
    sitemaps: [],
    crawl_delay_sec: null,
    disallows_all: false,
    disallows_all_googlebot: false,
  };

  const status = result.status;
  const refusedRedirect = current !== url && result.error?.code === 'blocked_address' ? current : null;
  if (gaveUp) {
    summary.status = 'missing';
  } else if (result.error === null && status >= 200 && status < 300) {
    summary.status = 'ok';
  } else if (result.error === null && status >= 400 && status < 500 && status !== 429) {
    summary.status = 'missing';
  }

  /** @param {string} target */
  const sameOrigin = (target) => originOf(target) === origin;

  if (summary.status === 'unreachable') {
    return {
      summary, isAllowed: (target) => !sameOrigin(target), refusedRedirect, allowsAgents: (target) => !sameOrigin(target),
      agentGroup: () => 'none', preference: () => ({ group: 'none', allows: () => null }), preferences: NO_PREFERENCES,
      generalGroup: () => NO_GENERAL,
    };
  }
  if (summary.status === 'missing') {
    return {
      summary, isAllowed: () => true, refusedRedirect: null, allowsAgents: () => true,
      agentGroup: () => 'none', preference: () => ({ group: 'none', allows: () => null }), preferences: NO_PREFERENCES,
      generalGroup: () => NO_GENERAL,
    };
  }

  const text = (result.body ?? Buffer.alloc(0)).toString('utf8').replace(/^\uFEFF/, '');
  /** @type {WeakRef<RobotsFile>|undefined} */
  let reading;
  /**
   * The file as read. Hundreds of files are kept at a time (robots-cache.js, link-check.js), and one built for it takes 11 MB once it is
   * read, over twenty times its text. So only the text, the preferences and the summary with the addresses of its `Sitemap` lines are
   * kept for good, 2.8 MB at most: what else was read is held weakly, and the text is read again when that memory was reclaimed. The
   * functions returned below must therefore call `file` each time and not keep what it gave them.
   */
  const file = () => {
    let read = reading?.deref();
    if (read === undefined) {
      read = { parsed: parseRobotsTxt(text), decide: createDecider() };
      reading = new WeakRef(read);
    }
    return read;
  };

  const delay = groupFor(file().parsed, [productToken])?.crawlDelay;
  summary.crawl_delay_sec = typeof delay === 'number' && Number.isFinite(delay) && delay >= 0 ? delay : null;
  summary.disallows_all = disallowsAll((target) => allowed(file(), ['*'], target), origin);
  summary.disallows_all_googlebot = disallowsAll((target) => allowed(file(), ['Googlebot'], target), origin);

  const seen = new Set();
  for (const raw of file().parsed.sitemaps.slice(0, MAX_SITEMAP_VALUES)) {
    // To read a host name with letters outside ASCII takes time that grows with the square of its length: a second for 16,000 letters.
    if (raw.length > MAX_URL_LENGTH) continue;
    await nextTurn();
    const normalized = normalizeUrl(raw, url);
    if (normalized === null || seen.has(normalized)) continue;
    seen.add(normalized);
    summary.sitemaps.push(normalized);
  }

  return {
    summary,
    isAllowed: (target) => !sameOrigin(target) || allowed(file(), [productToken], target),
    refusedRedirect: null,
    allowsAgents: (target, agents) => !sameOrigin(target) || groupKind(file().parsed, agents) === 'named' || allowed(file(), agents, target, true),
    agentGroup: (agents) => groupKind(file().parsed, agents),
    preference: (token) => {
      const read = preferenceGroup(file(), token);
      return { group: read.group, allows: (target) => (sameOrigin(target) ? read.allows(target) : null) };
    },
    preferences: file().parsed.preferences,
    generalGroup: () => generalGroupOf(file(), summary.disallows_all),
  };
}
