// RDFa (vocab, prefix, typeof, property, rel, resource) under schema.org → the Products the JSON-LD reader would read
// from the same items. Built like the microdata reader (microdata.js). Pure.

/** @import { RdfaProduct } from '../types.js' */
/** @import { DomNode } from './dom.js' */

import { LIMITS } from '../config.js';
import { clip, collapseWhitespace } from '../util/strings.js';
import { normalizeUrl } from '../util/url.js';
import { attr } from './dom.js';
import { assignProperty, distinctProducts } from './microdata.js';

/** Top-level items read per page. */
export const MAX_ITEMS = 200;
/** How deep items nest in one another. */
export const MAX_DEPTH = 16;
/** Nodes visited per page while reading items (an item's descendants, the nodes of a text value) and tokens used. */
export const MAX_VISITS = 200_000;
/**
 * Tokens taken from one `typeof`, `property`, `rel` or `prefix` attribute; the rest are not read. Also the most
 * prefixes mapped to schema.org at one element.
 */
export const MAX_TOKENS = 32;
/** A `vocab`, or the IRI a `prefix` maps a prefix to, that is schema.org's. */
const SCHEMA_VOCAB = /^https?:\/\/(?:www\.)?schema\.org\/?$/;
/** A schema.org type or property given as a URL: its name. */
const SCHEMA_URL = /^https?:\/\/(?:www\.)?schema\.org\/([A-Za-z][A-Za-z0-9]*)$/;
/** A term (a name without a prefix), which the schema.org `vocab` in scope turns into a schema.org name. */
const TERM = /^[A-Za-z][A-Za-z0-9]*$/;
/** A CURIE whose reference is a term (RDFa Core 1.1, section 9): its prefix and the term. */
const CURIE = /^([A-Za-z_][A-Za-z0-9_.-]*):([A-Za-z][A-Za-z0-9]*)$/;
/** A prefix declared in a `prefix` attribute (`schema:`). */
const PREFIX_NAME = /^([A-Za-z_][A-Za-z0-9_.-]*):$/;
/** The prefixes that RDFa's initial context (https://www.w3.org/2011/rdfa-context/rdfa-1.1) maps to schema.org. */
const INITIAL_PREFIXES = new Set(['schema']);
/** The types worth reading the page's RDFa for. */
const PRODUCT_TYPES = new Set(['Product', 'ProductGroup']);
/** Elements whose text is not part of a property's text value. */
const NO_TEXT = new Set(['script', 'style', 'template', 'noscript']);

/**
 * The RDFa attributes of an element, read once per page: `typeof`, `property` and `resource`; the CURIEs and IRIs
 * (tokens with a colon) among the first `MAX_TOKENS` tokens of its `rel` (`rel`: null when there are none). A `rel` of
 * terms is read as absent: in HTML it holds link types (`nofollow`, `noopener`, `stylesheet`), which a `vocab` would
 * otherwise turn into schema.org names; HTML+RDFa 1.1 (section 3.1, item 7) drops them next to `property`, and this
 * reader drops them everywhere. Also whether it has `resource`, `href` or `src` (`iri`) and `content`; whether a
 * schema.org `vocab` is in scope there (its own `vocab`, else the nearest one above it); the prefixes that map to
 * schema.org there; and whether the element starts another subject for its descendants (`startsSubject`).
 * @typedef {{type: string|null, prop: string|null, rel: string[]|null, resource: string|null, iri: boolean,
 *   content: boolean, schema: boolean, prefixes: ReadonlySet<string>, subject: boolean}} RdfaAttributes
 */
/** @type {RdfaAttributes} */
const NO_MARK = Object.freeze({
  type: null, prop: null, rel: null, resource: null, iri: false, content: false, schema: false,
  prefixes: INITIAL_PREFIXES, subject: false,
});

/**
 * What an element passes to its descendants: whether a schema.org `vocab` is in scope (`schema`), the prefixes that
 * map to schema.org, whether a `rel` above hangs (`hanging`: it has no object of its own, so the descendants that
 * start a subject next are its objects, RDFa Core 1.1, section 7.5, steps 6 and 11), and whether their subject is an
 * item (`inItem`: an element with `typeof` above starts it, and no element with `resource`, `href` or `src` and no
 * `typeof` has started another subject since).
 * @typedef {{schema: boolean, prefixes: ReadonlySet<string>, hanging: boolean, inItem: boolean}} RdfaScope
 */
/** @type {RdfaScope} */
const DOCUMENT_SCOPE = Object.freeze({ schema: false, prefixes: INITIAL_PREFIXES, hanging: false, inItem: false });

/**
 * True when what is inside an element describes another subject than the item around it (RDFa Core 1.1, section 7.5,
 * without `about` and `rev`). Without `rel` (step 5): it has `typeof`, or it has `resource`, `href` or `src` and
 * either no `property` (step 5.2: that IRI is the new subject) or a `content` (with `property` and no `content`,
 * step 5.1 keeps the parent's subject, and the IRI is only the property's value). With `rel` (step 6): it has
 * `resource`, `href` or `src`, or `typeof`, whose IRI or item is the `rel`'s object and what its descendants describe;
 * with neither, the `rel` hangs and the descendants keep the parent's subject.
 * @param {{type: string|null, prop: string|null, rel: string[]|null, iri: boolean, content: boolean}} mark
 */
function startsSubject(mark) {
  if (mark.rel !== null) return mark.type !== null || mark.iri;
  return mark.type !== null || (mark.iri && (mark.prop === null || mark.content));
}

/**
 * True when an element does nothing in RDFa (step 5.2 sets `skip element`), so a `rel` that hangs above it passes to
 * its descendants.
 * @param {RdfaAttributes} mark
 */
function skips(mark) {
  return mark.rel === null && mark.type === null && mark.prop === null && !mark.iri;
}

/**
 * @typedef {Object} RdfaRead
 * @property {RdfaProduct[]} products
 * @property {number} visits   Nodes pushed and attribute tokens used while reading items (at most `MAX_VISITS`).
 * @property {boolean} limited  A cap stopped the reading: `MAX_VISITS`, more than `MAX_ITEMS` top-level items, nesting
 *   past `MAX_DEPTH`, a `typeof`, `property`, `rel` or `prefix` with more than `MAX_TOKENS` tokens, or more than
 *   `MAX_TOKENS` prefixes mapped to schema.org at one element.
 */

/**
 * Every Product in the page's RDFa, read as the JSON-LD reader reads a block (extract/jsonld.js, `productUnits`):
 * each top-level item (an element with `typeof` that is no other item's object: it has no `property`, and when its
 * subject is an item (`inItem`), no `rel` and, without a `rel`, no `rel` hangs above it) becomes an object with `@type` (the schema.org names
 * of its `typeof`) and its properties, a nested item as an object. A name is a schema.org name when it is a term (no
 * prefix) under a schema.org `vocab`, a CURIE whose prefix maps to schema.org (`schema` does in RDFa's initial
 * context; a `prefix` attribute maps a prefix to schema.org, or elsewhere, for the element and its descendants), or a
 * schema.org URL; any other name is not read. An item's properties are the elements with `property` or `rel` among
 * its descendants, not looking inside an element that starts another subject (`startsSubject`), in document order.
 * A `property`'s value is the nested item for an element with `typeof`, else `content`, else (without `rel`) the IRI,
 * else the text. A `rel`'s value is the item its `typeof` starts, else the IRI in `resource`, `href` or `src`; a `rel`
 * with neither hangs, and its values are the items and IRIs that the next descendants start (RDFa Core 1.1, section
 * 7.5, steps 6 and 11: an element with `typeof`, or with an IRI and no `property` or a `content`, and no `rel`).
 * `rev` and `about` are not read. A product that the page also gives in JSON-LD or microdata (`known`) by the same
 * name or `url` is left out (`distinctProducts`). At most 20, in document order.
 * The page is walked once for the RDFa attributes, each element's attributes scanned once; nothing more is read when
 * no element has a `typeof` naming Product or ProductGroup. Each element's `typeof`, `property`, `rel` and `prefix`
 * are parsed once (their first `MAX_TOKENS` tokens); every use of the names in them counts their number, and every
 * node pushed onto a walk counts one, against `MAX_VISITS` for the page. Reading stops there and at `MAX_ITEMS`
 * top-level items.
 * @param {DomNode} document
 * @param {string} baseUrl
 * @param {{name: string|null, url: string|null}[]} known  The names and urls of the page's JSON-LD and microdata products
 *   and groups.
 * @param {string} pageUrl  The URL of the page, for variants that only link to another page (`productUnits`).
 * @returns {RdfaRead}
 */
export function readRdfa(document, baseUrl, known, pageUrl) {
  let limited = false;
  /** @type {Map<DomNode, RdfaAttributes>} */
  const marks = new Map();
  /** @type {DomNode[]} */
  const tops = [];
  /** @type {Map<DomNode, string[]>} */
  const typeCache = new Map();
  /** @type {Map<DomNode, string[]>} */
  const propCache = new Map();
  /** @type {Map<DomNode, string[]>} */
  const relCache = new Map();

  /**
   * The first `MAX_TOKENS` tokens of an attribute; past them the reader is limited.
   * @param {string|null} value
   * @returns {string[]}
   */
  const tokensOf = (value) => {
    /** @type {string[]} */
    const found = [];
    if (value === null) return found;
    const pattern = /\S+/g;
    for (let match = pattern.exec(value); match !== null; match = pattern.exec(value)) {
      if (found.length >= MAX_TOKENS) {
        limited = true;
        break;
      }
      found.push(match[0]);
    }
    return found;
  };
  /**
   * The schema.org names among tokens, read in the scope of an element.
   * @param {string[]} tokens
   * @param {RdfaAttributes} mark
   * @returns {string[]}
   */
  const namesIn = (tokens, mark) => {
    /** @type {string[]} */
    const found = [];
    for (const token of tokens) {
      const url = SCHEMA_URL.exec(token);
      const curie = url === null ? CURIE.exec(token) : null;
      let name;
      if (url !== null) name = url[1];
      else if (curie !== null) name = mark.prefixes.has(curie[1].toLowerCase()) ? curie[2] : undefined;
      else name = mark.schema && TERM.test(token) ? token : undefined;
      if (name !== undefined) found.push(name);
    }
    return found;
  };
  /**
   * The prefixes that map to schema.org at an element with a `prefix` attribute (RDFa Core 1.1, section 7.5, step 3;
   * prefixes are compared in lower case): those of its parent, with each prefix it maps to schema.org added and each it
   * maps elsewhere removed. At most `MAX_TOKENS` are kept, so copying them costs little.
   * @param {ReadonlySet<string>} outer
   * @param {string} value
   */
  const declare = (outer, value) => {
    const prefixes = new Set(outer);
    const tokens = tokensOf(value);
    for (let i = 0; i + 1 < tokens.length; i += 1) {
      const name = PREFIX_NAME.exec(tokens[i])?.[1].toLowerCase();
      if (name === undefined) continue;
      i += 1;
      if (name === '_') continue;
      if (!SCHEMA_VOCAB.test(tokens[i])) prefixes.delete(name);
      else if (prefixes.size < MAX_TOKENS || prefixes.has(name)) prefixes.add(name);
      else limited = true;
    }
    return prefixes;
  };
  /** @param {DomNode} node @returns {RdfaAttributes} */
  const markOf = (node) => marks.get(node) ?? NO_MARK;
  /** @param {DomNode} node */
  const parseTypes = (node) => {
    let list = typeCache.get(node);
    if (list === undefined) {
      list = namesIn(tokensOf(markOf(node).type), markOf(node));
      typeCache.set(node, list);
    }
    return list;
  };

  let wanted = false;
  /** @type {{node: DomNode, scope: RdfaScope}[]} */
  const walk = [{ node: document, scope: DOCUMENT_SCOPE }];
  while (walk.length > 0) {
    const { node, scope: outer } = /** @type {{node: DomNode, scope: RdfaScope}} */ (walk.pop());
    let scope = outer;
    if (node.tagName) {
      /** @type {RdfaAttributes} */
      const mark = { ...NO_MARK, schema: outer.schema, prefixes: outer.prefixes };
      let vocab = null;
      let prefix = null;
      let rel = null;
      for (const { name, value } of node.attrs ?? []) {
        if (name === 'vocab') vocab ??= value;
        else if (name === 'prefix') prefix ??= value;
        else if (name === 'rel') rel ??= value;
        else if (name === 'typeof') mark.type ??= value;
        else if (name === 'property') mark.prop ??= value;
        else if (name === 'resource') mark.resource ??= value;
        else if (name === 'content') mark.content = true;
        if (name === 'resource' || name === 'href' || name === 'src') mark.iri = true;
      }
      if (vocab !== null) mark.schema = SCHEMA_VOCAB.test(vocab.trim());
      if (prefix !== null) mark.prefixes = declare(outer.prefixes, prefix);
      if (rel !== null) {
        const kept = tokensOf(rel).filter((token) => token.includes(':'));
        if (kept.length > 0) mark.rel = kept;
      }
      mark.subject = startsSubject(mark);
      if (mark.type !== null || mark.prop !== null || mark.rel !== null || mark.subject) marks.set(node, mark);
      if (mark.type !== null) {
        if (!wanted && parseTypes(node).some((type) => PRODUCT_TYPES.has(type))) wanted = true;
        // Another item's object: with property (as before), or the object of a rel whose subject is an item.
        if (mark.prop === null && !(outer.inItem && (mark.rel !== null || outer.hanging))) {
          if (tops.length < MAX_ITEMS) tops.push(node);
          else limited = true;
        }
      }
      const hanging = skips(mark) ? outer.hanging : mark.rel !== null && !mark.iri && mark.type === null;
      const inItem = mark.type !== null || (mark.subject ? false : outer.inItem);
      if (mark.schema !== outer.schema || mark.prefixes !== outer.prefixes || hanging !== outer.hanging || inItem !== outer.inItem) {
        scope = { schema: mark.schema, prefixes: mark.prefixes, hanging, inItem };
      }
    }
    const children = node.childNodes ?? [];
    for (let i = children.length - 1; i >= 0; i -= 1) if (children[i].tagName) walk.push({ node: children[i], scope });
  }
  if (!wanted) return { products: [], visits: 0, limited: false };

  let visits = 0;
  /**
   * Count work against the page's visits: false, and nothing counted, once they would run out.
   * @param {number} count
   */
  const charge = (count) => {
    if (visits + count > MAX_VISITS) {
      visits = MAX_VISITS;
      limited = true;
      return false;
    }
    visits += count;
    return true;
  };
  /** @param {DomNode} node */
  const typesOf = (node) => {
    const list = parseTypes(node);
    return charge(Math.max(1, list.length)) ? list : [];
  };
  /**
   * The schema.org names of an element's `property` (`props`) or `rel`, parsed once, counted at each use.
   * @param {DomNode} node
   * @param {Map<DomNode, string[]>} cache
   * @param {(mark: RdfaAttributes) => string[]} tokens
   */
  const namesOf = (node, cache, tokens) => {
    let list = cache.get(node);
    if (list === undefined) {
      list = namesIn(tokens(markOf(node)), markOf(node));
      cache.set(node, list);
    }
    return charge(Math.max(1, list.length)) ? list : [];
  };
  /** @param {DomNode} node */
  const propsOf = (node) => namesOf(node, propCache, (mark) => tokensOf(mark.prop));
  /** @param {DomNode} node */
  const relsOf = (node) => namesOf(node, relCache, (mark) => mark.rel ?? []);
  /**
   * Push nodes onto a stack, last first so that the first is popped first, counting each against the page's visits:
   * once they are spent, the nodes past them are not pushed. Returns how many were pushed.
   * @param {DomNode[]} stack
   * @param {DomNode[]} nodes
   */
  const push = (stack, nodes) => {
    const allowed = Math.min(nodes.length, MAX_VISITS - visits);
    if (allowed < nodes.length) limited = true;
    visits += allowed;
    for (let i = allowed - 1; i >= 0; i -= 1) stack.push(nodes[i]);
    return allowed;
  };

  /**
   * The text of an element, without script, style, template and noscript text, read within the page's visits.
   * @param {DomNode} root
   */
  const textValue = (root) => {
    const wanted = 2 * LIMITS.maxStringLength;
    let length = 0;
    /** @type {string[]} */
    const parts = [];
    /** @type {DomNode[]} */
    const stack = [];
    push(stack, root.childNodes ?? []);
    while (stack.length > 0 && length < wanted) {
      const node = /** @type {DomNode} */ (stack.pop());
      if (node.nodeName === '#text') {
        const piece = (node.value ?? '').slice(0, wanted);
        parts.push(piece);
        length += piece.length;
      } else if (node.tagName && !NO_TEXT.has(node.tagName)) push(stack, node.childNodes ?? []);
    }
    return clip(collapseWhitespace(parts.join('')).trim(), LIMITS.maxStringLength);
  };

  /**
   * The URL in an element's `resource`, `href` or `src`, resolved against the page, or null.
   * @param {DomNode} node
   */
  const iriValue = (node) => {
    const url = markOf(node).resource ?? attr(node, 'href') ?? attr(node, 'src');
    return url === null ? null : clip(normalizeUrl(url, baseUrl) ?? url.trim(), LIMITS.maxStringLength);
  };
  /**
   * A property's value as RDFa reads it in HTML: `content`, else `datetime`, else (on an element without `rel`) the
   * URL in `resource`, `href` or `src` resolved against the page, else the element's text.
   * @param {DomNode} node
   * @returns {string}
   */
  const propertyValue = (node) => {
    const content = attr(node, 'content') ?? attr(node, 'datetime');
    if (content !== null) return clip(content.trim(), LIMITS.maxStringLength);
    return (markOf(node).rel === null ? iriValue(node) : null) ?? textValue(node);
  };

  /** @type {Map<Record<string, unknown>, DomNode>} each item object and its element */
  const elementOf = new Map();
  /**
   * @param {DomNode} item
   * @param {number} depth  The items around this one.
   * @returns {Record<string, unknown>}
   */
  const read = (item, depth) => {
    /** @type {Record<string, unknown>} No prototype: property names come from the page. */
    const object = Object.create(null);
    object['@type'] = typesOf(item);
    elementOf.set(object, item);
    if (depth >= MAX_DEPTH) {
      limited = true;
      return object;
    }
    /** @type {DomNode[]} */
    const pending = [];
    /** @type {(string[]|null)[]} For each pending node, the names of the rel that hangs above it, if one does. */
    const hangs = [];
    /** @param {DomNode[]} nodes @param {string[]|null} hang */
    const queue = (nodes, hang) => {
      for (let added = push(pending, nodes); added > 0; added -= 1) hangs.push(hang);
    };
    queue(item.childNodes ?? [], null);
    while (pending.length > 0) {
      const node = /** @type {DomNode} */ (pending.pop());
      const hang = /** @type {string[]|null} */ (hangs.pop());
      if (!node.tagName) continue;
      const mark = markOf(node);
      /** @type {Record<string, unknown>|undefined} */
      let nested;
      const nestedItem = () => (nested ??= read(node, depth + 1));
      if (mark.prop !== null) {
        const names = propsOf(node);
        if (names.length > 0) {
          const value = mark.type !== null ? nestedItem() : propertyValue(node);
          for (const name of names) assignProperty(object, name, value);
        }
      }
      /** @type {string[]|null} */
      let inner = null;
      if (mark.rel !== null) {
        const names = relsOf(node);
        if (mark.type !== null || mark.iri) {
          const value = names.length === 0 ? null : (mark.type !== null ? nestedItem() : iriValue(node));
          if (value !== null) for (const name of names) assignProperty(object, name, value);
        } else inner = names;
      } else if (hang !== null && hang.length > 0 && (mark.type !== null || mark.iri) && (mark.prop === null || mark.content)) {
        // The next element that starts a subject below a rel that hangs is that rel's object.
        const value = mark.type !== null ? nestedItem() : iriValue(node);
        if (value !== null) for (const name of hang) assignProperty(object, name, value);
      }
      // What is inside an element that starts another subject is not this item's.
      if (!mark.subject) queue(node.childNodes ?? [], skips(mark) ? hang : inner);
    }
    return object;
  };
  /** @type {Record<string, unknown>[]} */
  const items = [];
  for (const item of tops) {
    if (visits >= MAX_VISITS) {
      limited = true;
      break;
    }
    items.push(read(item, 0));
  }
  const { products } = distinctProducts(items, elementOf, known, baseUrl, pageUrl);
  return { products, visits, limited };
}
