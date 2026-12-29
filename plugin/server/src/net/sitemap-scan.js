// A small, tolerant scanner for the XML files that count as sitemaps: a urlset, a
// sitemap index, an RSS 2.0 and an Atom 1.0 feed. It understands just enough XML
// (elements, attributes, comments, CDATA, processing instructions, doctype,
// entities and namespace prefixes) to pull out their addresses. No XML dependency.

import { parseUrl } from '../util/url.js';
import { nextTurn } from './polite.js';

const ENTITIES = /** @type {Record<string, string>} */ ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" });
/** A sitemap nests four or five elements deep; deeper nesting is not a sitemap and would only cost memory. */
const MAX_DEPTH = 16;
/** A feed can hold the whole HTML of a post as elements (Atom content of the type xhtml, RFC 4287 4.1.3.3). */
const MAX_FEED_DEPTH = 256;
/** The protocol allows 50,000 entries per file; the rest of a longer file is ignored. */
const MAX_LOCS = 50_000;
/** An address longer than this cannot become a usable URL, so its text is not kept. */
const MAX_LOC_CHARS = 16 * 1024;
/** After this many addresses, or lines of a text file, other work gets a turn: reading them neither requests nor waits. */
export const ADDRESSES_PER_TURN = 100;

/**
 * A kind of sitemap file: what it counts as, the elements that lead from its root to an address, whether the last of them
 * gives the address in its `href` instead of its text, and how many elements may be open at once.
 * @typedef {{type: 'urlset'|'index', path: string[], inHref: boolean, maxDepth: number}} Shape
 */

/** The kinds by root element. The page of a feed's entry is in its `link` (sitemaps.org). @type {Map<string, Shape>} */
const SHAPES = new Map([
  ['urlset', { type: 'urlset', path: ['url', 'loc'], inHref: false, maxDepth: MAX_DEPTH }],
  ['sitemapindex', { type: 'index', path: ['sitemap', 'loc'], inHref: false, maxDepth: MAX_DEPTH }],
  ['rss', { type: 'urlset', path: ['channel', 'item', 'link'], inHref: false, maxDepth: MAX_FEED_DEPTH }],
  ['feed', { type: 'urlset', path: ['entry', 'link'], inHref: true, maxDepth: MAX_FEED_DEPTH }],
]);

/** The media types of a web page. */
const PAGE_TYPES = new Set(['text/html', 'application/xhtml+xml']);

/**
 * @param {string} text
 * @returns {string}
 */
function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (match, name) => {
    if (name[0] === '#') {
      const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    return ENTITIES[name] ?? match;
  });
}

/** An `&` that begins neither a character's number nor one of the five entities XML knows without a DTD. */
const BARE_AMPERSAND = /&(?!(?:#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);)/g;

/**
 * Where the next bare `&` stands, at `from` or after it; Infinity when there is none.
 * @param {string} xml
 * @param {number} from
 */
function nextBareAmpersand(xml, from) {
  BARE_AMPERSAND.lastIndex = from;
  return BARE_AMPERSAND.exec(xml)?.index ?? Infinity;
}

/** @param {string} text @param {number} index @returns {number} The number of the line `index` is on. */
function lineAt(text, index) {
  let line = 1;
  for (let at = text.indexOf('\n'); at !== -1 && at < index; at = text.indexOf('\n', at + 1)) line += 1;
  return line;
}

/**
 * Where a tag ends: at its first `>` outside the quoted value of an attribute, which may hold one (XML 1.0, 2.3). -1 when
 * the tag, or a quote in it, is never closed.
 * @param {string} xml
 * @param {number} from  A place in the tag, before its attributes.
 * @returns {number}
 */
function tagEnd(xml, from) {
  let at = from;
  let end = xml.indexOf('>', at);
  while (end !== -1) {
    const quote = xml.slice(at, end).search(/["']/);
    if (quote === -1) return end;
    const close = xml.indexOf(xml[at + quote], at + quote + 1);
    if (close === -1) return -1;
    at = close + 1;
    if (end < at) end = xml.indexOf('>', at);
  }
  return -1;
}

/**
 * The address of the web page that an Atom `link` leads to; empty for another link, such as one to the replies or to the
 * entry in another format. Without `rel` a link is an `alternate` one (RFC 4287, 4.2.7.2).
 * @param {string} tag
 * @returns {string}
 */
function atomPage(tag) {
  const link = /** @type {Record<string, string>} */ ({ href: '', rel: 'alternate', type: 'text/html' });
  // Every attribute is read, so that the text of one is not taken for another, but only these three are kept.
  for (const [, name, double, single] of tag.matchAll(/\s([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    if (Object.hasOwn(link, name)) link[name] = double ?? single;
  }
  const isPage = link.rel === 'alternate' && PAGE_TYPES.has(link.type.split(';', 1)[0].trim().toLowerCase());
  return isPage ? decodeEntities(link.href).trim() : '';
}

/**
 * @param {string} qname
 * @returns {{prefix: string, local: string}}
 */
function splitName(qname) {
  const colon = qname.indexOf(':');
  return colon === -1 ? { prefix: '', local: qname } : { prefix: qname.slice(0, colon), local: qname.slice(colon + 1) };
}

/**
 * Whether the open elements, root first, lead to an address in this kind of file, all with the namespace prefix of the root.
 * @param {{prefix: string, local: string}[]} open
 * @param {Shape} shape
 */
const leadsToAddress = (open, shape) => open.length === shape.path.length + 1
  && open.every(({ prefix, local }, i) => prefix === open[0].prefix && (i === 0 || local === shape.path[i - 1]));

/**
 * @typedef {Object} ScanResult
 * @property {'urlset'|'index'|null} type  null when the document is not a sitemap.
 * @property {string[]} locs               The addresses in document order (entities decoded, trimmed).
 * @property {string|null} error           Why the document is not a valid sitemap; never null without a `type`. With a
 *   `type`, the document is not well formed, but its addresses could be read.
 */

/**
 * Scan a sitemap document.
 *
 * Guarantees: `type` is 'urlset' when the root element is `urlset`, `rss` or
 * `feed`, 'index' when it is `sitemapindex`, and null for any other root or a
 * broken structure. `locs` then holds the address of every entry: the text of
 * the `loc` of a `url` (or `sitemap`) and of the `link` of an RSS `item`, and
 * the `href` of each `link` of an Atom `entry` that leads to a web page, each a
 * direct child with the same namespace prefix as the root. Other elements such
 * as `image:loc`, and the links of a feed itself, are ignored. An `&` that XML
 * does not allow (outside comments, CDATA and declarations) is an `error` that
 * names its line, and the scan goes on. When `partial` is true the document may
 * end mid-way and unclosed elements are not an error. Elements nested deeper
 * than `MAX_DEPTH`, or `MAX_FEED_DEPTH` in a feed, make the document invalid; at
 * most `MAX_LOCS` values are kept, and an address longer than `MAX_LOC_CHARS` is
 * replaced by an empty string.
 *
 * @param {string} xml
 * @param {{partial?: boolean}} [options]
 * @returns {ScanResult}
 */
export function scanSitemap(xml, { partial = false } = {}) {
  /** @type {{prefix: string, local: string}[]} */
  const stack = [];
  /** @type {string[]} */
  const locs = [];
  /** @type {Shape|undefined} */
  let shape;
  /** @type {string[]|null} */
  let capture = null;
  let captured = 0;
  let pos = 0;
  /** @type {string|null} */
  let error = null;
  let bare = nextBareAmpersand(xml, 0);

  /** @param {string} message @returns {ScanResult} */
  const invalid = (message) => ({ type: null, locs: [], error: message });
  /** What a document gives that ends inside this part: what was read so far, when the download was cut after the root began. @param {string} part */
  const endsInside = (part) => (partial && shape ? { type: shape.type, locs, error } : invalid(`unterminated ${part}`));
  /** @param {string} address */
  const add = (address) => {
    if (locs.length < MAX_LOCS) locs.push(address.length > MAX_LOC_CHARS ? '' : address);
  };
  /** Notes the first bare & of a text or a tag. Nothing asks about comments, CDATA and declarations, which may hold one. @param {number} from @param {number} to */
  const noteBareAmpersand = (from, to) => {
    if (bare < from) bare = nextBareAmpersand(xml, from);
    if (bare >= to) return;
    error = `line ${lineAt(xml, bare)} has a bare & or an entity XML does not know`;
    bare = Infinity;
  };

  while (pos < xml.length) {
    const lt = xml.indexOf('<', pos);
    const textEnd = lt === -1 ? xml.length : lt;
    if (textEnd > pos) {
      // The text at the very end is not judged: a cut download may end inside a reference.
      if (lt !== -1) noteBareAmpersand(pos, textEnd);
      if (capture) {
        captured += textEnd - pos;
        if (captured <= MAX_LOC_CHARS) capture.push(decodeEntities(xml.slice(pos, textEnd)));
      } else if (stack.length === 0 && xml.slice(pos, textEnd).trim() !== '') {
        return invalid(shape ? 'content after the root element' : 'not an XML document');
      }
    }
    if (lt === -1) break;

    if (xml.startsWith('<!--', lt)) {
      const end = xml.indexOf('-->', lt + 4);
      if (end === -1) return endsInside('comment');
      pos = end + 3;
      continue;
    }
    if (xml.startsWith('<![CDATA[', lt)) {
      const end = xml.indexOf(']]>', lt + 9);
      if (end === -1) return endsInside('CDATA section');
      if (capture) {
        captured += end - lt - 9;
        if (captured <= MAX_LOC_CHARS) capture.push(xml.slice(lt + 9, end));
      }
      pos = end + 3;
      continue;
    }
    if (xml.startsWith('<?', lt) || xml.startsWith('<!', lt)) {
      const end = xml.indexOf('>', lt + 2);
      if (end === -1) return endsInside('declaration');
      pos = end + 1;
      continue;
    }

    const end = tagEnd(xml, lt + 1);
    if (end === -1) return endsInside('tag');
    const raw = xml.slice(lt + 1, end);
    pos = end + 1;
    noteBareAmpersand(lt, end);

    if (raw.startsWith('/')) {
      const name = splitName(raw.slice(1).trim());
      const top = stack.pop();
      if (!top || top.prefix !== name.prefix || top.local !== name.local) {
        return invalid(`mismatched closing tag </${raw.slice(1).trim()}>`);
      }
      // Elements inside the one that gives the address close at a greater depth.
      if (capture && stack.length === shape?.path.length) {
        add(captured > MAX_LOC_CHARS ? '' : capture.join('').trim());
        capture = null;
        captured = 0;
      }
      continue;
    }

    const match = /^([A-Za-z_][\w.-]*(?::[A-Za-z_][\w.-]*)?)/.exec(raw);
    if (!match) return invalid('malformed tag');
    const name = splitName(match[1]);
    const selfClosing = raw.endsWith('/');

    if (!shape) {
      shape = SHAPES.get(name.local);
      if (!shape) return invalid(`root element <${match[1]}> is not urlset, sitemapindex, rss or feed`);
    } else if (stack.length === 0) {
      return invalid('more than one root element');
    }

    stack.push(name);
    if (!selfClosing && stack.length > shape.maxDepth) return invalid(`elements nested more than ${shape.maxDepth} deep`);
    if (leadsToAddress(stack, shape)) {
      const page = shape.inHref ? atomPage(raw) : '';
      if (page !== '') add(page);
      if (!shape.inHref && !selfClosing) capture = [];
    }
    if (selfClosing) stack.pop();
  }

  if (!shape) return invalid('empty document');
  if (stack.length > 0 && !partial) return invalid(`unclosed element <${stack[stack.length - 1].local}>`);
  return { type: shape.type, locs, error };
}

/**
 * Scan a plain-text sitemap (one absolute http(s) URL per non-empty line).
 * Single-pass indexOf scan with no backtracking regex. Other work runs after every `ADDRESSES_PER_TURN` lines.
 *
 * @param {string} text
 * @param {{partial?: boolean}} [options]
 * @returns {Promise<ScanResult>}
 */
export async function scanTextSitemap(text, { partial = false } = {}) {
  /** @type {string[]} */
  const locs = [];
  let pos = 0;
  let lineNum = 0;

  while (pos <= text.length) {
    const nl = text.indexOf('\n', pos);
    const end = nl === -1 ? text.length : nl;
    lineNum += 1;
    if (nl === -1 && partial && pos < text.length) break;
    if (lineNum % ADDRESSES_PER_TURN === 0) await nextTurn();

    const line = text.slice(pos, end).trim();
    if (line.length > MAX_LOC_CHARS) {
      // Too long to be a URL anyone can use: dropped like an XML loc, without its text.
      if (locs.length < MAX_LOCS) locs.push('');
    } else if (line !== '') {
      if (/\s/.test(line)) {
        return { type: null, locs: [], error: `line ${lineNum} is not a valid URL` };
      }
      const parsed = parseUrl(line);
      if (parsed === null) return { type: null, locs: [], error: `line ${lineNum} is not a valid URL` };
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { type: null, locs: [], error: `line ${lineNum} is not an http(s) URL` };
      }
      if (locs.length < MAX_LOCS) {
        locs.push(line);
      }
    }

    if (nl === -1) break;
    pos = nl + 1;
  }

  return { type: 'urlset', locs, error: null };
}
