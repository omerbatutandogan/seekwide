// Evaluation of the robots.txt rules robots-parse.js has read, with a bound on
// the time one path can take, whatever the file holds.
//
// robots-parser, which read and matched the rules up to version 0.1.0, matches a pattern against a path character by character while
// keeping every possible match length, which costs pattern length times path
// length for each rule. A 500 KiB file of wildcard rules and one long URL then
// stall the server for minutes. A robots.txt pattern only has `*` (any run of
// characters) and a final `$` (end of path), so the pieces between the
// wildcards can be found left to right instead, each at its first place: that
// answers the same question with one search of the path per piece.
//
// A 500 KiB file can hold 39,000 rules, and an audited page, or a site it links
// to, can choose both the file and the path. So a path that is searched often is
// cut into its parts once and the pieces are looked up among them (`finder`),
// and what was found for a path is shared by all crawlers that follow the same
// rules (`createDecider`).

import { MAX_URL_LENGTH, normalizeEscapes } from '../util/url.js';

/** @import { RobotsGroup, StoredRule } from './robots-parse.js' */

/**
 * @typedef {Object} CompiledRule
 * @property {number} length     Length of the stored pattern, which decides precedence.
 * @property {boolean} allow
 * @property {string[]} pieces   The pattern split at its wildcards; a run of `*` is one wildcard, since it matches the same paths.
 * @property {boolean} anchored  True when the pattern ends with `$`.
 */

/** Searches of one path for short pieces that are made with `indexOf`: an ordinary file has fewer, and tables would cost it more than they save. */
const PLAIN_SEARCHES = 100;
/** The longest piece that is looked up whole; a longer one is looked up by two parts of it. */
const MAX_WHOLE_PIECE = 32;
/**
 * The most a path longer than `MAX_URL_LENGTH` may cost: its length times what the rules can make `indexOf` read at each place
 * of it (`readPerPlace`). The slowest rules and paths of this cost we built took 0.3 seconds. 2,000 rules like `/*?filter1234=`
 * and a path of 4,000 characters stay below it.
 */
const MAX_LONG_PATH_COST = 2 ** 28;
/** What `indexOf` costs at one place of the path besides the letters of the piece it compares there, in letters. */
const PLACE_COST = 16;

/**
 * Where the parts of `length` characters stand in `path`: `places` gives the places of each part in ascending order, and
 * `first`, for each place, the first place with the same part, so two places hold the same part exactly when their numbers
 * are equal.
 * @param {string} path
 * @param {number} length
 */
function partsOf(path, length) {
  /** @type {Map<string, number[]>} */
  const places = new Map();
  /** @type {number[]} */
  const first = [];
  for (let at = 0; at + length <= path.length; at += 1) {
    const part = path.slice(at, at + length);
    const known = places.get(part);
    if (known === undefined) {
      places.set(part, [at]);
      first.push(at);
    } else {
      known.push(at);
      first.push(known[0]);
    }
  }
  return { places, first };
}

/**
 * The index of the first of the ascending `places` that is not before `from`; their number when all are.
 * @param {number[]} places
 * @param {number} from
 */
function firstFrom(places, from) {
  let low = 0;
  let high = places.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (places[middle] < from) low = middle + 1;
    else high = middle;
  }
  return low;
}

/**
 * A search of one path: `find(piece, from)` gives what `path.indexOf(piece, from)` gives.
 *
 * `indexOf` alone has no useful bound: in a path of one letter again and again it looks for the first letter of a short piece anew at
 * every place, and of a piece of more than 250 characters it uses only the last 250 to skip ahead. With 500 KiB of such pieces one
 * address of 2,000 characters took about a second. So it is used for a single character, which is one plain scan, and for the first
 * `PLAIN_SEARCHES` searches for pieces of up to `MAX_WHOLE_PIECE` characters. After them a piece is looked up in a table of all
 * parts of the path that are as long as the piece. A longer piece is looked up by its first and its last part of 32, 64, 128 …
 * characters (the largest power of two that fits): together the two cover the piece, so it stands at a place exactly when both parts
 * stand where it needs them. A table is built when the first piece needs it, and there are at most 37 of them for the longest
 * path the crawler keeps (`MAX_URL_LENGTH`).
 *
 * A longer path, which only the redirect of a linked site leads to, is searched with `indexOf` alone: its tables would take
 * hundreds of megabytes, and minutes once the parts have more than 16,383 characters, which V8 hashes by their length only. The
 * bound for such a path is `createDecider`'s.
 * @param {string} path
 * @returns {(piece: string, from: number) => number}
 */
export function finder(path) {
  if (path.length > MAX_URL_LENGTH) return (piece, from) => path.indexOf(piece, from);
  let searches = 0;
  /** @type {ReturnType<typeof partsOf>[]} By the length of the parts. */
  const tables = [];
  return (piece, from) => {
    const { length } = piece;
    if (length < 2) return path.indexOf(piece, from);
    if (length <= MAX_WHOLE_PIECE) {
      searches += 1;
      if (searches <= PLAIN_SEARCHES) return path.indexOf(piece, from);
    }
    const end = path.length - length;
    if (end < from) return -1;
    const size = length <= MAX_WHOLE_PIECE ? length : 2 ** (31 - Math.clz32(length));
    const gap = length - size;
    const { places, first } = (tables[size] ??= partsOf(path, size));
    const head = places.get(piece.slice(0, size));
    const tail = places.get(piece.slice(gap));
    if (head === undefined || tail === undefined) return -1;
    // Walk along the part that stands in fewer places, and look whether the other one stands where the piece needs it.
    const [starts, lead, other, wanted] = head.length <= tail.length ? [head, 0, gap, tail[0]] : [tail, gap, 0, head[0]];
    for (let i = firstFrom(starts, from + lead); i < starts.length; i += 1) {
      const at = starts[i] - lead;
      // The bound keeps the next line from reading past the end of `first`, which would make the loop twice as slow.
      if (at > end) return -1;
      if (first[at + other] === wanted) return at;
    }
    return -1;
  };
}

/**
 * @param {StoredRule} rule
 * @returns {CompiledRule}
 */
export function compileRule(rule) {
  // RFC 9309, 2.2.2: a percent-encoded unreserved character is compared as the character itself, in the rule as in the URL.
  // Precedence keeps the length of the stored rule, as robots-parser and Google's matcher count it.
  const pattern = normalizeEscapes(rule.pattern);
  const anchored = pattern.endsWith('$');
  const body = anchored ? pattern.slice(0, -1) : pattern;
  return { length: rule.pattern.length, allow: rule.allow, pieces: body.split(/\*+/), anchored };
}

/**
 * Whether `path` matches the rule. The first piece must start the path, the
 * pieces between wildcards must follow in order, and with `$` the last piece
 * must end it.
 *
 * Guarantees: the same answer as robots-parser 3.0.1's matcher (Google's
 * algorithm) for every pattern and path without escapes of unreserved characters (`compileRule` and `rulePath`
 * decode those in both, as RFC 9309 asks), and at most one search of the path
 * per piece.
 * @param {CompiledRule} rule
 * @param {string} path
 * @param {ReturnType<typeof finder>} [find]  A search of `path`; rules that are tried with the same path share one.
 * @returns {boolean}
 */
export function ruleMatches(rule, path, find = finder(path)) {
  const { pieces, anchored } = rule;
  const first = pieces[0];
  if (!path.startsWith(first)) return false;
  if (pieces.length === 1) return !anchored || path.length === first.length;
  let at = first.length;
  const lastIndex = pieces.length - 1;
  for (let i = 1; i < lastIndex; i += 1) {
    const found = find(pieces[i], at);
    if (found === -1) return false;
    at = found + pieces[i].length;
  }
  const last = pieces[lastIndex];
  if (anchored) return path.length - last.length >= at && path.endsWith(last);
  return find(last, at) !== -1;
}

/**
 * Whether `rule` decides rather than `other` when both match: the longer pattern does, and on a tie the one that allows.
 * @param {CompiledRule} rule
 * @param {CompiledRule|null} other  Null when no other rule matches.
 */
const outranks = (rule, other) => other === null || rule.length > other.length || (rule.length === other.length && rule.allow && !other.allow);

/**
 * The rule that decides for `path`: the longest matching pattern, and on a tie
 * the one that allows. Null when no rule matches.
 * @param {CompiledRule[]} rules
 * @param {string} path
 * @param {ReturnType<typeof finder>} [find]  As for `ruleMatches`.
 * @returns {CompiledRule|null}
 */
export function decidingRule(rules, path, find = finder(path)) {
  /** @type {CompiledRule|null} */
  let chosen = null;
  for (const rule of rules) {
    if (outranks(rule, chosen) && ruleMatches(rule, path, find)) chosen = rule;
  }
  return chosen;
}

/**
 * What `indexOf` can have to read at each place of a path when all these rules are searched in it.
 * @param {CompiledRule[]} rules
 */
function readPerPlace(rules) {
  let letters = 0;
  // The first piece is compared with the start of the path only.
  for (const { pieces } of rules) for (let i = 1; i < pieces.length; i += 1) letters += pieces[i].length + PLACE_COST;
  return letters;
}

/** Decides for a path that is too long to be searched for the rules of its group: it is disallowed, so it is not requested. @type {CompiledRule} */
export const TOO_LONG = Object.freeze({ length: Infinity, allow: false, pieces: [], anchored: false });

/**
 * The deciding rules of one file: `decide(group, path)` gives the rule of `group` that decides for `path`, null when none
 * matches or there is no group. For a path longer than `MAX_URL_LENGTH` that would cost more than `MAX_LONG_PATH_COST` with the
 * rules of the group, it gives `TOO_LONG` without a search.
 *
 * Every list of rules is compiled once. For the path asked last, the search of the path and the answer of every list and of
 * every group are kept, until another path is asked. So the questions of all crawlers about one path cost one pass over the rules
 * of the file together, however its groups share them. Ask path by path, not crawler by crawler.
 * @returns {(group: RobotsGroup|null, path: string) => CompiledRule|null}
 */
export function createDecider() {
  /** @type {WeakMap<StoredRule[], CompiledRule[]>} */
  const compiled = new WeakMap();
  /** @type {string|null} */
  let asked = null;
  let find = finder('');
  /** @type {Map<StoredRule[]|RobotsGroup, CompiledRule|null>} What decides for `asked`, by list and by group. */
  let answers = new Map();

  /** @param {StoredRule[]} list */
  const compiledOf = (list) => {
    let rules = compiled.get(list);
    if (rules === undefined) {
      rules = list.map(compileRule);
      compiled.set(list, rules);
    }
    return rules;
  };
  /** @param {StoredRule[]} list @param {string} path */
  const decideList = (list, path) => {
    let answer = answers.get(list);
    if (answer === undefined) {
      answer = decidingRule(compiledOf(list), path, find);
      answers.set(list, answer);
    }
    return answer;
  };
  /** @param {RobotsGroup} group @param {string} path */
  const decideGroup = (group, path) => {
    /** @type {CompiledRule|null} */
    let answer = null;
    for (const list of group.rules) {
      const own = decideList(list, path);
      if (own !== null && outranks(own, answer)) answer = own;
    }
    return answer;
  };
  /** @param {RobotsGroup} group @param {string} path */
  const tooLong = (group, path) => path.length > MAX_URL_LENGTH
    && path.length * group.rules.reduce((letters, list) => letters + readPerPlace(compiledOf(list)), 0) > MAX_LONG_PATH_COST;

  return (group, path) => {
    if (group === null) return null;
    if (path !== asked) {
      asked = path;
      find = finder(path);
      answers = new Map();
    }
    let answer = answers.get(group);
    if (answer === undefined) {
      answer = tooLong(group, path) ? TOO_LONG : decideGroup(group, path);
      answers.set(group, answer);
    }
    return answer;
  };
}

/**
 * The path compared with the rules: path and query of the URL, with the hex
 * digits of percent escapes in upper case and escapes of unreserved
 * characters decoded, as in the compiled rules.
 * @param {string} url  An absolute http(s) URL.
 * @returns {string}
 */
export function rulePath(url) {
  const parsed = new URL(url);
  return normalizeEscapes(parsed.pathname + parsed.search);
}
