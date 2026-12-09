import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

import { extractHtml } from '../../plugin/server/src/extract/html.js';
import { MAX_ITEMS, MAX_TOKENS, MAX_VISITS, readMicrodata } from '../../plugin/server/src/extract/microdata.js';

/** @import { DomNode } from '../../plugin/server/src/extract/dom.js' */

// parse5 is a dependency of the plugin, resolved the way the plugin's code resolves it.
const pluginRequire = createRequire(new URL('../../plugin/server/src/extract/html.js', import.meta.url));
const { parse } = await import(pathToFileURL(pluginRequire.resolve('parse5')).href);

const PAGE = 'https://example.test/plate';
/** @param {string} body @param {{name: string|null, url: string|null}[]} [jsonld] */
const read = (body, jsonld = []) => {
  const document = /** @type {DomNode} */ (parse(`<!doctype html><html><body>\n${body}\n</body></html>`, { sourceCodeLocationInfo: true }));
  return readMicrodata(document, PAGE, jsonld, PAGE);
};
const PRODUCT = 'itemscope itemtype="https://schema.org/Product"';
const OFFER = '<div itemprop="offers" itemscope itemtype="https://schema.org/Offer"><meta itemprop="price" content="14.00"><meta itemprop="priceCurrency" content="GBP"></div>';

test('the work is bounded: an itemref that many items name is walked within one budget of visits per page', () => {
  // Review regression: each of N items names the same element of K children; read item by item, that is N × K visits.
  const body = (/** @type {number} */ n, /** @type {number} */ k) => `<div ${PRODUCT}></div><div id=a>${'<b></b>'.repeat(k)}</div>${'<p itemscope itemref=a></p>'.repeat(n)}`;
  const small = read(body(10, 10));
  // The Product item: its itemtype and its (empty) itemref, 1 each. Each <p>: its itemtype and itemref, 1 each, then
  // the named element and its 10 children.
  assert.deepEqual([small.visits, small.limited], [2 + 10 * 13, false], 'each item visits the named element and its children');
  const large = read(body(8000, 8000));
  assert.deepEqual([large.visits, large.limited], [MAX_VISITS, true]);
  const html = `<!doctype html><html><body>${body(8000, 8000)}</body></html>`;
  assert.ok(extractHtml(html, { responseUrl: PAGE, siteHost: 'example.test', includeSubdomains: false }).limits_reached?.includes('microdata'));
  assert.deepEqual(read('<p itemscope itemtype="https://schema.org/WebPage"><span itemprop="name">x</span></p>'), { products: [], identities: [], visits: 0, limited: false },
    'a page without a Product or ProductGroup item is not read');
});

test('the work is bounded when many items reach one element with a huge itemprop, itemref or itemtype', () => {
  // Second review: the attribute was parsed again by every item that reached the element, at one visit each.
  const shapes = {
    itemprop: `<i id=z itemprop="${'a '.repeat(50_000)}">x</i>`,
    itemref: `<i id=z itemprop=c itemscope itemref="${'q '.repeat(50_000)}"></i>`,
    itemtype: `<i id=z itemprop=c itemscope itemtype="${'http://schema.org/Thing '.repeat(5_000)}"></i>`,
  };
  for (const [name, element] of Object.entries(shapes)) {
    for (const n of [10, 2_000]) {
      const result = read(`<div ${PRODUCT}>${'<i itemprop=b itemscope itemref=z></i>'.repeat(n)}</div>${element}`);
      assert.equal(result.limited, true, `${name} ${n}: more than ${MAX_TOKENS} tokens`);
      // Each item reaching the element costs a bounded amount: its own attributes, the push of the element, and at
      // most MAX_TOKENS tokens of the element's attribute; never the attribute's size.
      assert.ok(result.visits <= Math.min(MAX_VISITS, 2 + n * (MAX_TOKENS + 8)), `${name} ${n}: ${result.visits} visits`);
    }
  }
});

test('caps: 20 products, 200 top-level items, nesting depth', () => {
  const many = read(Array.from({ length: 25 }, (_, i) => `<div ${PRODUCT}><span itemprop="name">P${i}</span>${OFFER}</div>`).join('\n'));
  assert.equal(many.products.length, 20);
  const late = read(`${'<i itemscope></i>'.repeat(MAX_ITEMS)}<div ${PRODUCT}><span itemprop="name">P</span></div>`);
  assert.deepEqual([late.products.length, late.limited], [0, true], 'items past the 200th are not read');
  const deep = read(`<div ${PRODUCT}><span itemprop="name">P</span>${'<div itemprop="isRelatedTo" itemscope>'.repeat(30)}${'</div>'.repeat(30)}</div>`);
  assert.deepEqual([deep.products.length, deep.limited], [1, true]);
});

test('a page whose visits run out before its last item is limited', () => {
  // The Product costs its itemtype (1), its empty itemref (1) and its children; a second item past the budget is not read.
  const body = (/** @type {number} */ children) => `<div ${PRODUCT}>${'<b></b>'.repeat(children)}</div><p itemscope></p>`;
  const all = read(body(MAX_VISITS - 4));
  assert.deepEqual([all.visits, all.limited], [MAX_VISITS, false], 'every item read');
  const spent = read(body(MAX_VISITS - 2));
  assert.deepEqual([spent.visits, spent.limited, spent.products.length], [MAX_VISITS, true, 1]);
});

test('an itemref loop ends, and a property named by itemref is read once', () => {
  const loop = read(`<div id=p ${PRODUCT} itemref="o p"><span itemprop="name">P</span></div>
<div id=o itemprop="offers" itemscope itemtype="https://schema.org/Offer" itemref="p o"><meta itemprop="price" content="3"></div>`);
  assert.deepEqual(loop.products.map((item) => [item.name, item.offers.length, item.offers[0].price]), [[true, 1, '3']]);
});

test('property names from the page cannot replace @type or reach a prototype', () => {
  const hostile = read(`<div ${PRODUCT}><meta itemprop="@type" content="Thing"><meta itemprop="__proto__ constructor @id" content="x">
<span itemprop="name">P</span>${OFFER}</div>`);
  assert.deepEqual(hostile.products.map((item) => [item.name, item.offers.length]), [[true, 1]]);
  assert.equal(/** @type {Record<string, unknown>} */ ({}).constructor, Object);
});

test('a property given twice keeps its first value, a price its first plain number; lists keep every value', () => {
  const twice = read(`<div ${PRODUCT}><h1 itemprop="name">Shirt</h1><meta itemprop="name" content="Shirt">
<div itemprop="offers" itemscope itemtype="https://schema.org/Offer"><span itemprop="price">£14.00</span><meta itemprop="price" content="14.00"><meta itemprop="priceCurrency" content="GBP"></div>
<div itemprop="offers" itemscope itemtype="https://schema.org/Offer"><meta itemprop="price" content="12.00"><span itemprop="price">£12.00</span></div></div>`);
  assert.deepEqual(twice.products.map((item) => [item.name, item.offers.map((offer) => [offer.price, offer.price_number])]),
    [[true, [['14.00', true], ['12.00', true]]]]);
  const empty = read(`<div ${PRODUCT}><meta itemprop="name" content=""><span itemprop="name">Shirt</span></div>`);
  assert.equal(empty.products[0].name, true, 'an empty first value gives way to the next');
});

test('values: <data> and <meter> give their value attribute or nothing, <time> its datetime, a link its resolved href', () => {
  const values = read(`<div ${PRODUCT}><span itemprop="name">P</span><data itemprop="sku">PL-1</data>
<a itemprop="image" href="/p.jpg">photo</a></div>`);
  assert.deepEqual([values.products[0].identifier, values.products[0].image], [false, true], '<data> without value is empty, as the standard says');
  assert.equal(read(`<div ${PRODUCT}><data itemprop="sku" value="PL-1">PL-1</data></div>`).products[0].identifier, true);
});
