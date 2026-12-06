// Microdata (itemscope, itemtype, itemprop) → the Products the JSON-LD reader would read from the same items. Pure.

/** @import { MicrodataProduct } from '../types.js' */
/** @import { DomNode } from './dom.js' */

import { LIMITS } from '../config.js';
import { clip, collapseWhitespace } from '../util/strings.js';
import { normalizeUrl } from '../util/url.js';
import { attr, lineOf, textOf } from './dom.js';
import { productIdentity, productUnits } from './jsonld.js';

const MAX_PRODUCTS = 20;
/** How deep items nest in one another, and how many property elements are read per page. */
const MAX_DEPTH = 16;
const MAX_PROPERTIES = 10_000;
/** A schema.org type or property given as a URL: its name. */
const SCHEMA_URL = /^https?:\/\/(?:www\.)?schema\.org\/([A-Za-z][A-Za-z0-9]*)$/;
/** The item types worth reading the page's microdata for. */
const PRODUCT_ITEMTYPE = /^https?:\/\/(?:www\.)?schema\.org\/Product(?:Group)?$/;
/** Elements whose property value is a URL, and the attribute that holds it (HTML Living Standard, microdata). */
const URL_ATTR = new Map([
  ['audio', 'src'], ['embed', 'src'], ['iframe', 'src'], ['img', 'src'], ['source', 'src'], ['track', 'src'], ['video', 'src'],
  ['a', 'href'], ['area', 'href'], ['link', 'href'], ['object', 'data'],
]);

/** @param {string|null} value @returns {string[]} Whitespace-separated tokens, case kept. */
const split = (value) => (value ?? '').split(/\s+/).filter((token) => token !== '');

/**
 * A property's value as the HTML Living Standard's microdata model reads it, except that a `content` attribute counts
 * on any element, as shop themes write it (`<span itemprop="price" content="14.00">£14</span>`): `content`,
 * else a URL attribute resolved against the page, `value` of `<data>` and `<meter>`, `datetime` of `<time>`, else the
 * element's text.
 * @param {DomNode} node
 * @param {string} baseUrl
 * @returns {string}
 */
function propertyValue(node, baseUrl) {
  const tag = node.tagName ?? '';
  const content = attr(node, 'content');
  if (content !== null || tag === 'meta') return clip((content ?? '').trim(), LIMITS.maxStringLength);
  const urlAttr = URL_ATTR.get(tag);
  if (urlAttr !== undefined) {
    const raw = attr(node, urlAttr) ?? '';
    return clip(normalizeUrl(raw, baseUrl) ?? raw.trim(), LIMITS.maxStringLength);
  }
  const value = tag === 'data' || tag === 'meter' ? attr(node, 'value') : tag === 'time' ? attr(node, 'datetime') : null;
  if (value !== null) return clip(value.trim(), LIMITS.maxStringLength);
  return clip(collapseWhitespace(textOf(node, false, LIMITS.maxStringLength)).trim(), LIMITS.maxStringLength);
}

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
 * Every Product in the page's microdata, read as the JSON-LD reader reads a block (extract/jsonld.js, `productUnits`):
 * each top-level item (an element with `itemscope` and no `itemprop`) becomes an object with `@type` (the schema.org
 * names of its `itemtype`) and its properties, a nested item as an object. Properties are found as the microdata model
 * finds them: the item's descendants with `itemprop`, not looking inside nested items, and the elements its `itemref`
 * names by id. A product that a JSON-LD Product of the page gives by the same name (letter case and spaces aside) or the
 * same `url` is left out: the JSON-LD one is read. At most `MAX_PRODUCTS`, in document order.
 * @param {DomNode} document
 * @param {string} baseUrl
 * @param {{name: string|null, url: string|null}[]} jsonld  The names and urls of the page's JSON-LD products.
 * @returns {MicrodataProduct[]}
 */
export function microdataProducts(document, baseUrl, jsonld) {
  let wanted = false;
  for (const node of elements(document)) {
    if (attr(node, 'itemscope') !== null && split(attr(node, 'itemtype')).some((type) => PRODUCT_ITEMTYPE.test(type))) {
      wanted = true;
      break;
    }
  }
  if (!wanted) return [];
  /** @type {DomNode[]} */
  const tops = [];
  /** @type {Map<DomNode, number>} document order */
  const order = new Map();
  /** @type {Map<string, DomNode>} the first element with each id */
  const byId = new Map();
  for (const node of elements(document)) {
    order.set(node, order.size);
    const id = attr(node, 'id');
    if (id !== null && id !== '' && !byId.has(id)) byId.set(id, node);
    if (attr(node, 'itemscope') !== null && attr(node, 'itemprop') === null) tops.push(node);
  }

  /** @type {Map<Record<string, unknown>, DomNode>} each item object and its element */
  const elementOf = new Map();
  let budget = MAX_PROPERTIES;
  /**
   * @param {DomNode} item
   * @param {Set<DomNode>} open  The items being read, so that an item that contains itself through `itemref` ends.
   * @returns {Record<string, unknown>}
   */
  const read = (item, open) => {
    const types = split(attr(item, 'itemtype')).map((type) => SCHEMA_URL.exec(type)?.[1]).filter((type) => type !== undefined);
    /** @type {Record<string, unknown>} */
    const object = { '@type': types };
    elementOf.set(object, item);
    if (open.size >= MAX_DEPTH) return object;
    open.add(item);
    /** @type {DomNode[]} */
    const properties = [];
    const seen = new Set([item]);
    const refs = split(attr(item, 'itemref')).map((id) => byId.get(id)).filter((node) => node !== undefined);
    /** @type {DomNode[]} */
    const pending = [...[...(item.childNodes ?? [])].reverse(), ...refs.reverse()];
    while (pending.length > 0 && budget > 0) {
      const node = /** @type {DomNode} */ (pending.pop());
      if (!node.tagName || seen.has(node)) continue;
      seen.add(node);
      if (attr(node, 'itemprop') !== null) {
        properties.push(node);
        budget -= 1;
      }
      if (attr(node, 'itemscope') !== null) continue;
      const children = node.childNodes ?? [];
      for (let i = children.length - 1; i >= 0; i -= 1) pending.push(children[i]);
    }
    properties.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
    for (const node of properties) {
      const value = attr(node, 'itemscope') === null ? propertyValue(node, baseUrl) : open.has(node) ? null : read(node, open);
      if (value === null) continue;
      for (const token of split(attr(node, 'itemprop'))) {
        const name = SCHEMA_URL.exec(token)?.[1] ?? token;
        const current = object[name];
        object[name] = current === undefined ? value : Array.isArray(current) ? [...current, value] : [current, value];
      }
    }
    open.delete(item);
    return object;
  };
  const items = tops.map((item) => read(item, new Set()));

  const names = new Set(jsonld.map((identity) => identity.name?.replace(/\s+/g, ' ').toLowerCase()).filter((name) => name !== undefined));
  const urls = new Set(jsonld.map((identity) => (identity.url === null ? undefined : normalizeUrl(identity.url, baseUrl) ?? identity.url)).filter((url) => url !== undefined));
  /** @type {MicrodataProduct[]} */
  const out = [];
  for (const { node, summary } of productUnits(items)) {
    if (out.length >= MAX_PRODUCTS) break;
    const { name, url } = productIdentity(node);
    if (name !== null && names.has(name.replace(/\s+/g, ' ').toLowerCase())) continue;
    if (url !== null && urls.has(normalizeUrl(url, baseUrl) ?? url)) continue;
    const element = elementOf.get(node);
    out.push({ ...summary, line: element === undefined ? null : lineOf(element) });
  }
  return out;
}
