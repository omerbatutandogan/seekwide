// Microdata (itemscope, itemtype, itemprop) → the Products the JSON-LD reader would read from the same items. Pure.

/** @import { MicrodataProduct } from '../types.js' */
/** @import { DomNode } from './dom.js' */

import { LIMITS } from '../config.js';
import { clip, collapseWhitespace } from '../util/strings.js';
import { normalizeUrl } from '../util/url.js';
import { attr, lineOf } from './dom.js';
import { productIdentity, productUnits } from './jsonld.js';

const MAX_PRODUCTS = 20;
/** Top-level items read per page. */
export const MAX_ITEMS = 200;
/** How deep items nest in one another. */
export const MAX_DEPTH = 16;
/**
 * Nodes visited per page while reading items: every node looked at for properties (an item's descendants and the
 * elements its `itemref` names, again for each item that names them) and every node read for a text value.
 */
export const MAX_VISITS = 200_000;
/** A schema.org type or property given as a URL: its name. */
const SCHEMA_URL = /^https?:\/\/(?:www\.)?schema\.org\/([A-Za-z][A-Za-z0-9]*)$/;
/** The item types worth reading the page's microdata for. */
const PRODUCT_ITEMTYPE = /^https?:\/\/(?:www\.)?schema\.org\/Product(?:Group)?$/;
/** Elements whose property value is a URL, and the attribute that holds it (HTML Living Standard, microdata). */
const URL_ATTR = new Map([
  ['audio', 'src'], ['embed', 'src'], ['iframe', 'src'], ['img', 'src'], ['source', 'src'], ['track', 'src'], ['video', 'src'],
  ['a', 'href'], ['area', 'href'], ['link', 'href'], ['object', 'data'],
]);
/** Elements whose text is not part of a property's text value. */
const NO_TEXT = new Set(['script', 'style', 'template', 'noscript']);
/**
 * The properties the product reader takes as a list (extract/jsonld.js). Any other property given more than once keeps
 * its first non-empty value, and `price` and `lowPrice` their first plain number when a later one is and the first is not.
 */
const LISTS = new Set(['offers', 'review', 'hasVariant', 'image', 'brand', 'aggregateRating', 'priceSpecification', 'availability', 'mainEntity', 'isVariantOf']);
const PRICES = new Set(['price', 'lowPrice']);
const PLAIN_PRICE = /^\d+(?:\.\d+)?$/;

/** Tokens taken from one `itemprop`, `itemref` or `itemtype` attribute; the rest are not read. */
export const MAX_TOKENS = 32;

/**
 * The microdata attributes of an element, read once per page.
 * @typedef {{scope: boolean, prop: string|null, ref: string|null, type: string|null}} ItemAttributes
 */
/** @type {ItemAttributes} */
const NO_MARK = Object.freeze({ scope: false, prop: null, ref: null, type: null });

/**
 * Every element of a document, in document order (`<template>` contents are a separate fragment and are not walked).
 * @param {DomNode} document
 * @returns {Generator<DomNode>}
 */
function* elements(document) {
  /** @type {DomNode[]} */
  const stack = [document];
  while (stack.length > 0) {
    const node = /** @type {DomNode} */ (stack.pop());
    if (node.tagName) yield node;
    const children = node.childNodes ?? [];
    for (let i = children.length - 1; i >= 0; i -= 1) if (children[i].tagName) stack.push(children[i]);
  }
}

/**
 * Add a value to a property of an item object read from microdata or RDFa (extract/rdfa.js): a property the product
 * reader takes as a list (`LISTS`) collects every value; any other keeps its first non-empty value, and `price` and
 * `lowPrice` their first plain number when a later one is and the first is not.
 * @param {Record<string, unknown>} object
 * @param {string} name
 * @param {unknown} value
 */
export function assignProperty(object, name, value) {
  const current = object[name];
  if (current === undefined) object[name] = value;
  else if (LISTS.has(name)) {
    if (Array.isArray(current)) current.push(value);
    else object[name] = [current, value];
  }
  else if (current === '' || (PRICES.has(name) && typeof current === 'string' && !PLAIN_PRICE.test(current)
    && typeof value === 'string' && PLAIN_PRICE.test(value))) object[name] = value;
}

/**
 * The Products of a page's microdata or RDFa items (`productUnits`), at most `MAX_PRODUCTS` in document order, each
 * with the line of its element, without those that a product the page gives in another syntax (`known`) gives by the
 * same name (letter case and runs of spaces aside) or the same `url` (both resolved against the page). `identities`
 * holds the name and url of each product kept, of the group of each variant kept, and of each product left out as one
 * given before (so that a product of the next reader that shares only the url of one left out here is left out too),
 * for the next reader.
 * @param {Record<string, unknown>[]} items
 * @param {Map<Record<string, unknown>, DomNode>} elementOf  Each item object and its element.
 * @param {{name: string|null, url: string|null}[]} known
 * @param {string} baseUrl
 * @param {string} pageUrl
 * @returns {{products: MicrodataProduct[], identities: {name: string|null, url: string|null}[]}}
 */
export function distinctProducts(items, elementOf, known, baseUrl, pageUrl) {
  /** @param {string} name */
  const fold = (name) => name.replace(/\s+/g, ' ').toLowerCase();
  const names = new Set(known.flatMap((identity) => (identity.name === null ? [] : [fold(identity.name)])));
  const urls = new Set(known.flatMap((identity) => (identity.url === null ? [] : [normalizeUrl(identity.url, baseUrl) ?? identity.url])));
  /** @type {MicrodataProduct[]} */
  const products = [];
  /** @type {{name: string|null, url: string|null}[]} */
  const identities = [];
  const groups = new Set();
  for (const { node, group, summary } of productUnits(items, { pageUrl, baseUrl })) {
    if (products.length >= MAX_PRODUCTS) break;
    const { name, url } = productIdentity(node);
    if ((name !== null && names.has(fold(name))) || (url !== null && urls.has(normalizeUrl(url, baseUrl) ?? url))) {
      identities.push({ name, url });
      continue;
    }
    const element = elementOf.get(node);
    products.push({ ...summary, line: element === undefined ? null : lineOf(element) });
    identities.push({ name, url });
    if (group !== null && !groups.has(group)) {
      groups.add(group);
      identities.push(productIdentity(group));
    }
  }
  return { products, identities };
}

/**
 * @typedef {Object} MicrodataRead
 * @property {MicrodataProduct[]} products
 * @property {{name: string|null, url: string|null}[]} identities  The name and url of each product read, of the group of
 *   each variant read, and of each product left out as one the JSON-LD gives, for the RDFa reader (extract/rdfa.js).
 * @property {number} visits   Nodes pushed and attribute tokens used while reading items (at most `MAX_VISITS`).
 * @property {boolean} limited  A cap stopped the reading: `MAX_VISITS`, more than `MAX_ITEMS` top-level items, nesting
 *   past `MAX_DEPTH`, or an attribute with more than `MAX_TOKENS` tokens.
 */

/**
 * Every Product in the page's microdata, read as the JSON-LD reader reads a block (extract/jsonld.js, `productUnits`):
 * each top-level item (an element with `itemscope` and no `itemprop`) becomes an object with `@type` (the schema.org
 * names of its `itemtype`) and its properties, a nested item as an object. Properties are found as the microdata model
 * finds them: the item's descendants with `itemprop`, not looking inside nested items, and the elements its `itemref`
 * names by id. A product that a JSON-LD Product or ProductGroup of the page gives by the same name (letter case and
 * spaces aside) or the same `url` is left out: the JSON-LD one is read. At most `MAX_PRODUCTS`, in document order.
 * The page is walked once to find a Product item and, when there is one, once more for the items, ids and microdata
 * attributes, each element's attributes scanned once. Each element's `itemprop`, `itemref` and `itemtype` are parsed
 * once (their first `MAX_TOKENS` tokens) and each property value read once; every use of them counts its tokens, and
 * every node pushed onto a walk counts one, against `MAX_VISITS` for the page. Reading stops there and at `MAX_ITEMS`
 * top-level items.
 * @param {DomNode} document
 * @param {string} baseUrl
 * @param {{name: string|null, url: string|null}[]} jsonld  The names and urls of the page's JSON-LD products and groups.
 * @param {string} pageUrl  The URL of the page, for variants that only link to another page (`productUnits`).
 * @returns {MicrodataRead}
 */
export function readMicrodata(document, baseUrl, jsonld, pageUrl) {
  let limited = false;
  /**
   * The first `MAX_TOKENS` whitespace-separated tokens of an attribute, case kept; past them the reader is limited.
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

  let wanted = false;
  for (const node of elements(document)) {
    if (attr(node, 'itemscope') !== null && tokensOf(attr(node, 'itemtype')).some((type) => PRODUCT_ITEMTYPE.test(type))) {
      wanted = true;
      break;
    }
  }
  if (!wanted) return { products: [], identities: [], visits: 0, limited: false };
  limited = false;
  /** @type {DomNode[]} */
  const tops = [];
  /** @type {Map<DomNode, number>} document order */
  const order = new Map();
  /** @type {Map<string, DomNode>} the first element with each id */
  const byId = new Map();
  /** @type {Map<DomNode, ItemAttributes>} the microdata attributes of each element that has one, read once */
  const marks = new Map();
  for (const node of elements(document)) {
    order.set(node, order.size);
    /** @type {ItemAttributes} */
    const mark = { scope: false, prop: null, ref: null, type: null };
    let id = null;
    for (const { name, value } of node.attrs ?? []) {
      if (name === 'id') id ??= value;
      else if (name === 'itemscope') mark.scope = true;
      else if (name === 'itemprop') mark.prop ??= value;
      else if (name === 'itemref') mark.ref ??= value;
      else if (name === 'itemtype') mark.type ??= value;
    }
    if (id !== null && id !== '' && !byId.has(id)) byId.set(id, node);
    if (mark.scope || mark.prop !== null) marks.set(node, mark);
    if (mark.scope && mark.prop === null) {
      if (tops.length < MAX_ITEMS) tops.push(node);
      else limited = true;
    }
  }
  /** @param {DomNode} node @returns {ItemAttributes} */
  const markOf = (node) => marks.get(node) ?? NO_MARK;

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
  /**
   * The tokens of an element's attribute, parsed and mapped once per page (`cache`), each use counted against the
   * page's visits (one per token, at least one): an element that many items reach costs each of them its tokens.
   * @template T
   * @param {Map<DomNode, T[]>} cache
   * @param {DomNode} node
   * @param {() => T[]} parse
   * @returns {T[]}
   */
  const cached = (cache, node, parse) => {
    let list = cache.get(node);
    if (list === undefined) {
      list = parse();
      cache.set(node, list);
    }
    return charge(Math.max(1, list.length)) ? list : [];
  };
  /** @type {Map<DomNode, string[]>} */
  const typeCache = new Map();
  /** @type {Map<DomNode, string[]>} */
  const propCache = new Map();
  /** @type {Map<DomNode, DomNode[]>} */
  const refCache = new Map();
  /** @param {DomNode} node */
  const typesOf = (node) => cached(typeCache, node, () => tokensOf(markOf(node).type)
    .map((type) => SCHEMA_URL.exec(type)?.[1]).filter((type) => type !== undefined));
  /** @param {DomNode} node */
  const propsOf = (node) => cached(propCache, node, () => tokensOf(markOf(node).prop)
    .map((token) => SCHEMA_URL.exec(token)?.[1] ?? token).filter((name) => !name.startsWith('@') && name !== '__proto__'));
  /** @param {DomNode} node */
  const refsOf = (node) => cached(refCache, node, () => tokensOf(markOf(node).ref)
    .map((id) => byId.get(id)).filter((target) => target !== undefined));
  /** @type {Map<DomNode, string>} the value of each property element that is not an item, read once */
  const values = new Map();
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
   * A property's value as the HTML Living Standard's microdata model reads it, except that a `content` attribute counts
   * on any element, as shop themes write it (`<span itemprop="price" content="14.00">£14</span>`): `content`, else a
   * URL attribute resolved against the page, `value` of `<data>` and `<meter>` (empty without one), `datetime` of
   * `<time>`, else the element's text.
   * @param {DomNode} node
   * @returns {string}
   */
  const propertyValue = (node) => {
    const tag = node.tagName ?? '';
    const content = attr(node, 'content');
    if (content !== null || tag === 'meta') return clip((content ?? '').trim(), LIMITS.maxStringLength);
    const urlAttr = URL_ATTR.get(tag);
    if (urlAttr !== undefined) {
      const raw = attr(node, urlAttr) ?? '';
      return clip(normalizeUrl(raw, baseUrl) ?? raw.trim(), LIMITS.maxStringLength);
    }
    if (tag === 'data' || tag === 'meter') return clip((attr(node, 'value') ?? '').trim(), LIMITS.maxStringLength);
    const datetime = tag === 'time' ? attr(node, 'datetime') : null;
    if (datetime !== null) return clip(datetime.trim(), LIMITS.maxStringLength);
    return textValue(node);
  };

  /** @type {Map<Record<string, unknown>, DomNode>} each item object and its element */
  const elementOf = new Map();
  /**
   * @param {DomNode} item
   * @param {Set<DomNode>} open  The items being read, so that an item that contains itself through `itemref` ends.
   * @returns {Record<string, unknown>}
   */
  const read = (item, open) => {
    /** @type {Record<string, unknown>} No prototype: property names come from the page. */
    const object = Object.create(null);
    object['@type'] = typesOf(item);
    elementOf.set(object, item);
    if (open.size >= MAX_DEPTH) {
      limited = true;
      return object;
    }
    open.add(item);
    /** @type {DomNode[]} */
    const properties = [];
    const seen = new Set([item]);
    /** @type {DomNode[]} */
    const pending = [];
    // The item's own descendants are popped first, then the elements its itemref names.
    push(pending, refsOf(item));
    push(pending, item.childNodes ?? []);
    while (pending.length > 0) {
      const node = /** @type {DomNode} */ (pending.pop());
      if (!node.tagName || seen.has(node)) continue;
      seen.add(node);
      const mark = markOf(node);
      if (mark.prop !== null) properties.push(node);
      if (!mark.scope) push(pending, node.childNodes ?? []);
    }
    properties.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
    for (const node of properties) {
      const names = propsOf(node);
      if (names.length === 0) continue;
      let value = null;
      if (!markOf(node).scope) {
        value = values.get(node) ?? null;
        if (value === null) {
          value = propertyValue(node);
          values.set(node, value);
        }
      } else if (!open.has(node)) value = read(node, open);
      if (value === null) continue;
      for (const name of names) assignProperty(object, name, value);
    }
    open.delete(item);
    return object;
  };
  /** @type {Record<string, unknown>[]} */
  const items = [];
  for (const item of tops) {
    if (visits >= MAX_VISITS) {
      limited = true;
      break;
    }
    items.push(read(item, new Set()));
  }

  const { products, identities } = distinctProducts(items, elementOf, jsonld, baseUrl, pageUrl);
  return { products, identities, visits, limited };
}
