// Reading a robots.txt file into groups of rules (RFC 9309, section 2).
//
// Up to version 0.1.0 the robots-parser package read the file. This parser
// reads it the same way, line by line, with one difference that RFC 9309
// 2.2.4 requires: a line that is not a rule (`Sitemap:`, `Crawl-delay:`,
// `Host:`, or a record the crawler does not know) no longer ends the run of
// `User-agent` lines that starts a group. With robots-parser,
//
//   User-agent: seekwide
//   Sitemap: https://example.com/sitemap.xml
//   User-agent: other
//   Disallow: /x
//
// gave `seekwide` no rule, so the crawler requested /x. Here both agents share
// the group, as the RFC says. The rules are matched in robots-match.js.

/**
 * A rule as stored: the pattern with non-ASCII characters percent-encoded and
 * the hex digits of every escape in upper case, and whether it allows.
 * @typedef {{pattern: string, allow: boolean}} StoredRule
 */

/**
 * What the file says to one agent.
 * @typedef {Object} RobotsGroup
 * @property {StoredRule[][]} rules  One list for each group of the file that names the agent and has an `Allow` or `Disallow`
 *   line, in file order; the list is empty when those lines have no value. All agents of a group hold the same list, never a
 *   copy: one group can name tens of thousands of agents and hold tens of thousands of rules.
 * @property {number} [crawlDelay]  The agent's last `Crawl-delay` that is a number.
 */

/**
 * @typedef {Object} ParsedRobots
 * @property {Map<string, RobotsGroup>} groups  By product token. An agent has a group once a rule or a
 *   `Crawl-delay` line follows its `User-agent` line; groups of one agent are merged (RFC 9309 2.2.1).
 * @property {Set<string>} named   Every token a `User-agent` line names, with or without a group.
 * @property {string[]} sitemaps   `Sitemap` values in file order, as written.
 * @property {{content_usage: string[], content_signal: string[], lines: number}} preferences  The values of the first
 *   `MAX_PREFERENCE_LINES` `Content-Usage` (draft-ietf-aipref-attach) and `Content-Signal` (Cloudflare) lines, as written and
 *   clipped to `MAX_PREFERENCE_CHARS`, and how many such lines the file has. They are kept for the ai module; they change
 *   nothing about which URLs a crawler may fetch, and a line of either kind does not end a run of `User-agent` lines.
 */

/** Preference lines of each kind kept from one file. */
export const MAX_PREFERENCE_LINES = 20;
/** Characters kept of one preference value. */
export const MAX_PREFERENCE_CHARS = 500;

/**
 * The product token a `User-agent` value names: lower case, without a version
 * ("Seekwide/0.1" names "seekwide"), trimmed.
 * @param {string} value
 * @returns {string}
 */
export function agentToken(value) {
  const lower = value.toLowerCase();
  const slash = lower.indexOf('/');
  return (slash === -1 ? lower : lower.slice(0, slash)).trim();
}

/**
 * A rule's pattern as stored: characters outside ASCII percent-encoded, `%`
 * kept as written, escapes upper-cased. A pattern that cannot be encoded (a
 * lone surrogate) is kept as written.
 * @param {string} pattern
 * @returns {string}
 */
function storedPattern(pattern) {
  let encoded;
  try {
    encoded = encodeURI(pattern).replace(/%25/g, '%');
  } catch {
    encoded = pattern;
  }
  return encoded.replace(/%[0-9a-fA-F]{2}/g, (escape) => escape.toUpperCase());
}

/**
 * Read a robots.txt file.
 *
 * Guarantees, line by line: lines end at CR, LF or CRLF; a `#` starts a
 * comment; a line without a `:` or with an empty name is ignored; names are
 * case-insensitive and values trimmed. A `User-agent` line that follows a rule
 * (`Allow` or `Disallow`) starts a new group; one that follows another
 * `User-agent` line, or only lines of other records, adds its agent to the
 * group being started. An `Allow` or `Disallow` with an empty value creates the
 * group without adding a rule. A `Crawl-delay`, which RFC 9309 does not define,
 * is for the agents named since the last rule or `Crawl-delay`: an agent that
 * joins the group after it changes nobody's delay. One that is not a number is
 * ignored (an empty one is 0). `Sitemap` values are kept wherever they appear,
 * and so are the first `Content-Usage` and `Content-Signal` values
 * (`preferences`), clipped.
 * @param {string} text
 * @returns {ParsedRobots}
 */
export function parseRobotsTxt(text) {
  /** @type {Map<string, RobotsGroup>} */
  const groups = new Map();
  /** @type {Set<string>} */
  const named = new Set();
  /** @type {string[]} */
  const sitemaps = [];
  /** @type {ParsedRobots['preferences']} */
  const preferences = { content_usage: [], content_signal: [], lines: 0 };
  /** @type {Set<string>} The agents the next rule is for. */
  let agents = new Set();
  /** @type {Set<string>} The agents the next `Crawl-delay` is for. */
  let paced = new Set();
  /** @type {StoredRule[]|null} The rules since the last `User-agent` line; null without an `Allow` or `Disallow` line. */
  let rules = null;
  /** @type {number|null} The last number a `Crawl-delay` line gave since then; NaN when none was one, null without such a line. */
  let delay = null;

  /** @param {string} agent @returns {RobotsGroup} */
  const groupOf = (agent) => {
    let group = groups.get(agent);
    if (group === undefined) {
      group = { rules: [] };
      groups.set(agent, group);
    }
    return group;
  };

  /** Give the agents what the lines since the last `User-agent` line say: once per agent, not once per agent and line. */
  const handOut = () => {
    if (rules !== null) {
      for (const agent of agents) groupOf(agent).rules.push(rules);
      agents = new Set();
    }
    if (delay !== null) {
      for (const agent of paced) {
        const group = groupOf(agent);
        if (!Number.isNaN(delay)) group.crawlDelay = delay;
      }
    }
    if (rules !== null || delay !== null) paced = new Set();
    rules = null;
    delay = null;
  };

  for (const raw of text.split(/\r\n|\r|\n/)) {
    const hash = raw.indexOf('#');
    const line = hash === -1 ? raw : raw.slice(0, hash);
    const colon = line.indexOf(':');
    if (colon === -1) continue;
    const name = line.slice(0, colon).trim().toLowerCase();
    if (name === '') continue;
    const value = line.slice(colon + 1).trim();

    if (name === 'user-agent') {
      handOut();
      if (value === '') continue;
      const token = agentToken(value);
      agents.add(token);
      paced.add(token);
      named.add(token);
    } else if (name === 'allow' || name === 'disallow') {
      rules ??= [];
      if (value !== '') rules.push({ pattern: storedPattern(value), allow: name === 'allow' });
    } else if (name === 'crawl-delay') {
      const seconds = Number(value);
      if (delay === null || !Number.isNaN(seconds)) delay = seconds;
    } else if (name === 'sitemap' && value !== '') {
      sitemaps.push(value);
    } else if (name === 'content-usage' || name === 'content-signal') {
      preferences.lines += 1;
      const list = name === 'content-usage' ? preferences.content_usage : preferences.content_signal;
      if (list.length < MAX_PREFERENCE_LINES) list.push(value.slice(0, MAX_PREFERENCE_CHARS));
    }
  }
  handOut();
  return { groups, named, sitemaps, preferences };
}

/**
 * The group a crawler with these product tokens (most specific first) follows:
 * the group of the first token that has one, else the `*` group, else none.
 * @param {ParsedRobots} parsed
 * @param {string[]} agents
 * @returns {RobotsGroup|null}
 */
export function groupFor(parsed, agents) {
  for (const agent of agents) {
    const group = parsed.groups.get(agentToken(agent));
    if (group !== undefined) return group;
  }
  return parsed.groups.get('*') ?? null;
}
