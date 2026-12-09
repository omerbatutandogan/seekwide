// RDFa Lite (vocab, typeof, property, resource) under schema.org → the Products the JSON-LD reader would read from the
// same items. Built like the microdata reader (microdata.js). Pure.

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
/** Tokens taken from one `typeof` or `property` attribute; the rest are not read. */
export const MAX_TOKENS = 32;
/** A `vocab` that makes plain terms schema.org names. */
const SCHEMA_VOCAB = /^https?:\/\/(?:www\.)?schema\.org\/?$/;
/** A schema.org type or property given as a URL: its name. */
const SCHEMA_URL = /^https?:\/\/(?:www\.)?schema\.org\/([A-Za-z][A-Za-z0-9]*)$/;
/** A term (a name without a prefix), which the schema.org `vocab` in scope turns into a schema.org name. */
const TERM = /^[A-Za-z][A-Za-z0-9]*$/;
/** The types worth reading the page's RDFa for. */
const PRODUCT_TYPES = new Set(['Product', 'ProductGroup']);
/** Elements whose text is not part of a property's text value. */
const NO_TEXT = new Set(['script', 'style', 'template', 'noscript']);

/**
 * The RDFa attributes of an element, read once per page, whether a schema.org `vocab` is in scope there (its own
 * `vocab`, else the nearest one above it), and whether the element starts another subject (`startsSubject`).
 * @typedef {{type: string|null, prop: string|null, resource: string|null, schema: boolean, subject: boolean}} RdfaAttributes
 */
/** @type {RdfaAttributes} */
const NO_MARK = Object.freeze({ type: null, prop: null, resource: null, schema: false, subject: false });

/**
 * True when what is inside an element describes another subject than the item around it (RDFa Core 1.1, section 7.5,
 * step 5, without `about`, `rel` and `rev`): it has `typeof`, or it has `resource`, `href` or `src` and either no
 * `property` (step 5.2: that IRI is the new subject) or a `content` (with `property` and no `content`, step 5.1 keeps
 * the parent's subject, and the IRI is only the property's value).
 * @param {{type: string|null, prop: string|null}} mark
 * @param {boolean} iri  The element has `resource`, `href` or `src`.
 * @param {boolean} content  The element has `content`.
 */
function startsSubject(mark, iri, content) {
  return mark.type !== null || (iri && (mark.prop === null || content));
}

/**
 * @typedef {Object} RdfaRead
 * @property {RdfaProduct[]} products
 * @property {number} visits   Nodes pushed and attribute tokens used while reading items (at most `MAX_VISITS`).
 * @property {boolean} limited  A cap stopped the reading: `MAX_VISITS`, more than `MAX_ITEMS` top-level items, nesting
 *   past `MAX_DEPTH`, or a `typeof` or `property` with more than `MAX_TOKENS` tokens.
 */

/**
 * Every Product in the page's RDFa Lite, read as the JSON-LD reader reads a block (extract/jsonld.js, `productUnits`):
 * each top-level item (an element with `typeof` and no `property`) becomes an object with `@type` (the schema.org names
 * of its `typeof`) and its properties, a nested item (an element with `typeof` and `property`) as an object. A name is
 * a schema.org name when it is a term (no prefix) under a schema.org `vocab`, or a schema.org URL; any other name,
 * such as `schema:Product`, is not read. An item's properties are the elements with `property` among its descendants,
 * not looking inside an element that starts another subject (`startsSubject`), in document order. A product
 * that the page also gives in JSON-LD or microdata (`known`) by the same name or `url` is left out
 * (`distinctProducts`). At most 20, in document order.
 * The page is walked once for the RDFa attributes, each element's attributes scanned once; nothing more is read when
 * no element under a schema.org `vocab` has a `typeof` naming Product or ProductGroup. Each element's `typeof` and
 * `property` are parsed once (their first `MAX_TOKENS` tokens); every use of them counts its tokens, and every node
 * pushed onto a walk counts one, against `MAX_VISITS` for the page. Reading stops there and at `MAX_ITEMS` top-level
 * items.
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

  /**
   * The schema.org names among the first `MAX_TOKENS` tokens of an attribute; past them the reader is limited.
   * @param {string|null} value
   * @param {boolean} schema  A schema.org `vocab` is in scope, so a term is a name.
   * @returns {string[]}
   */
  const namesOf = (value, schema) => {
    /** @type {string[]} */
    const found = [];
    if (value === null) return found;
    const pattern = /\S+/g;
    let count = 0;
    for (let match = pattern.exec(value); match !== null; match = pattern.exec(value)) {
      if (count >= MAX_TOKENS) {
        limited = true;
        break;
      }
      count += 1;
      const name = SCHEMA_URL.exec(match[0])?.[1] ?? (schema && TERM.test(match[0]) ? match[0] : undefined);
      if (name !== undefined) found.push(name);
    }
    return found;
  };
  /** @param {DomNode} node @returns {RdfaAttributes} */
  const markOf = (node) => marks.get(node) ?? NO_MARK;
  /** @param {DomNode} node */
  const parseTypes = (node) => {
    let list = typeCache.get(node);
    if (list === undefined) {
      list = namesOf(markOf(node).type, markOf(node).schema);
      typeCache.set(node, list);
    }
    return list;
  };

  let wanted = false;
  /** @type {{node: DomNode, schema: boolean}[]} */
  const walk = [{ node: document, schema: false }];
  while (walk.length > 0) {
    const { node, schema: outer } = /** @type {{node: DomNode, schema: boolean}} */ (walk.pop());
    let schema = outer;
    if (node.tagName) {
      /** @type {RdfaAttributes} */
      const mark = { type: null, prop: null, resource: null, schema, subject: false };
      let vocab = null;
      let iri = false;
      let content = false;
      for (const { name, value } of node.attrs ?? []) {
        if (name === 'vocab') vocab ??= value;
        else if (name === 'typeof') mark.type ??= value;
        else if (name === 'property') mark.prop ??= value;
        else if (name === 'resource') mark.resource ??= value;
        else if (name === 'content') content = true;
        if (name === 'resource' || name === 'href' || name === 'src') iri = true;
      }
      if (vocab !== null) schema = SCHEMA_VOCAB.test(vocab.trim());
      mark.schema = schema;
      mark.subject = startsSubject(mark, iri, content);
      if (mark.type !== null || mark.prop !== null || mark.subject) marks.set(node, mark);
      if (mark.type !== null) {
        if (!wanted && parseTypes(node).some((type) => PRODUCT_TYPES.has(type))) wanted = true;
        if (mark.prop === null) {
          if (tops.length < MAX_ITEMS) tops.push(node);
          else limited = true;
        }
      }
    }
    const children = node.childNodes ?? [];
    for (let i = children.length - 1; i >= 0; i -= 1) if (children[i].tagName) walk.push({ node: children[i], schema });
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
  /** @param {DomNode} node */
  const propsOf = (node) => {
    let list = propCache.get(node);
    if (list === undefined) {
      list = namesOf(markOf(node).prop, markOf(node).schema);
      propCache.set(node, list);
    }
    return charge(Math.max(1, list.length)) ? list : [];
  };
  /**
   * Push nodes onto a stack, last first so that the first is popped first, counting each against the page's visits:
   * once they are spent, the nodes past them are not pushed.
   * @param {DomNode[]} stack
   * @param {DomNode[]} nodes
   */
  const push = (stack, nodes) => {
    const allowed = Math.min(nodes.length, MAX_VISITS - visits);
    if (allowed < nodes.length) limited = true;
    visits += allowed;
    for (let i = allowed - 1; i >= 0; i -= 1) stack.push(nodes[i]);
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
   * A property's value as RDFa reads it in HTML: `content`, else `datetime`, else the URL in `resource`, `href` or
   * `src` resolved against the page, else the element's text.
   * @param {DomNode} node
   * @returns {string}
   */
  const propertyValue = (node) => {
    const content = attr(node, 'content') ?? attr(node, 'datetime');
    if (content !== null) return clip(content.trim(), LIMITS.maxStringLength);
    const url = markOf(node).resource ?? attr(node, 'href') ?? attr(node, 'src');
    if (url !== null) return clip(normalizeUrl(url, baseUrl) ?? url.trim(), LIMITS.maxStringLength);
    return textValue(node);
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
    push(pending, item.childNodes ?? []);
    while (pending.length > 0) {
      const node = /** @type {DomNode} */ (pending.pop());
      if (!node.tagName) continue;
      const mark = markOf(node);
      if (mark.prop !== null) {
        const names = propsOf(node);
        if (names.length > 0) {
          const value = mark.type !== null ? read(node, depth + 1) : propertyValue(node);
          for (const name of names) assignProperty(object, name, value);
        }
      }
      // What is inside an element that starts another subject is not this item's.
      if (!mark.subject) push(pending, node.childNodes ?? []);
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
