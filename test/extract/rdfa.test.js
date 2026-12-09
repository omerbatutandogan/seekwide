import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

import { extractHtml } from '../../plugin/server/src/extract/html.js';
import { MAX_DEPTH, MAX_ITEMS, MAX_TOKENS, MAX_VISITS, readRdfa } from '../../plugin/server/src/extract/rdfa.js';
import { assertWithin, cpuMs } from '../helpers/timing.js';

/** @import { DomNode } from '../../plugin/server/src/extract/dom.js' */

// parse5 is a dependency of the plugin, resolved the way the plugin's code resolves it.
const pluginRequire = createRequire(new URL('../../plugin/server/src/extract/html.js', import.meta.url));
const { parse } = await import(pathToFileURL(pluginRequire.resolve('parse5')).href);

const PAGE = 'https://example.test/plate';
/** @param {string} body */
const documentOf = (body) => /** @type {DomNode} */ (parse(`<!doctype html><html><body>\n${body}\n</body></html>`, { sourceCodeLocationInfo: true }));
/** @param {string} body @param {{name: string|null, url: string|null}[]} [known] */
const read = (body, known = []) => readRdfa(documentOf(body), PAGE, known, PAGE);
/** @param {string} body */
const limitsOf = (body) => extractHtml(`<!doctype html><html><body>${body}</body></html>`, { responseUrl: PAGE, siteHost: 'example.test', includeSubdomains: false }).limits_reached ?? [];
const VOCAB = 'vocab="https://schema.org/"';
const PRODUCT = `${VOCAB} typeof="Product"`;
const OFFER = '<div property="offers" typeof="Offer"><meta property="price" content="14.00"><meta property="priceCurrency" content="GBP"></div>';

test('only schema.org names are read: a term under a schema.org vocab (http or https) or a schema.org URL', () => {
  for (const vocab of ['https://schema.org/', 'http://schema.org/', 'https://schema.org', 'http://www.schema.org/']) {
    const result = read(`<div vocab="${vocab}" typeof="Product"><span property="name">P</span>${OFFER}</div>`);
    assert.deepEqual(result.products.map((item) => [item.name, item.offers.length]), [[true, 1]], vocab);
  }
  assert.equal(read(`<body ${VOCAB}><main><div typeof="Product"><span property="name">P</span></div></main></body>`).products.length, 1,
    'the vocab of an element above the item');
  assert.equal(read('<div typeof="https://schema.org/Product"><span property="https://schema.org/name">P</span></div>').products[0].name, true,
    'URLs need no vocab');
  assert.deepEqual(read('<div typeof="Product"><span property="name">P</span></div>').products, [], 'no vocab');
  assert.deepEqual(read('<div vocab="https://example.test/terms#" typeof="Product"><span property="name">P</span></div>').products, [], 'another vocab');
  assert.deepEqual(read(`<div ${VOCAB}><div vocab="https://example.test/v#" typeof="Product"></div></div>`).products, [], 'an inner vocab replaces the outer one');
  // Google's product snippet page writes its RDFa examples with the schema: prefix; prefixes are not read in this version.
  assert.deepEqual(read('<div typeof="schema:Product"><div property="schema:name" content="Executive Anvil"></div></div>').products, []);
  const prefixedName = read(`<div ${PRODUCT}><span property="schema:name">P</span>${OFFER}</div>`);
  assert.equal(prefixedName.products[0].name, false, 'a prefixed property is not read');
});

test('values: content, resource and href resolved against the page, else the text', () => {
  const [item] = read(`<div ${PRODUCT}><span property="name" content="Plate">Shown name</span>
<a property="image" href="/p.jpg">photo</a><span property="sku" resource="SKU-1"></span>
<div property="offers" typeof="Offer"><span property="price">14.00</span><span property="priceCurrency">GBP</span>
<link property="availability" href="https://schema.org/InStock"></div></div>`).products;
  assert.deepEqual([item.name, item.image, item.identifier, item.offers[0].price, item.offers[0].currency, item.offers[0].availability],
    [true, true, true, '14.00', 'GBP', true]);
});

test('an element with typeof or resource starts another subject; nested Offer, AggregateOffer, Brand and AggregateRating are objects', () => {
  const [item] = read(`<div ${PRODUCT}><span property="name">P</span>
<div property="brand" typeof="Brand"><span property="name">Acme</span></div>
<div property="aggregateRating" typeof="AggregateRating"><span property="ratingValue">4</span><span property="ratingCount">3</span></div>
<div property="offers" typeof="AggregateOffer"><span property="lowPrice">10</span><span property="priceCurrency">USD</span></div>
<div resource="#other"><span property="description">Not this product's</span></div>
<div typeof="Thing"><span property="sku">Not this product's</span></div></div>`).products;
  assert.deepEqual([item.brand, item.rating, item.offers, item.description, item.identifier], [
    true, { rating_value: true, count: true },
    [{ kind: 'AggregateOffer', price: '10', price_number: true, price_value: 10, currency: 'USD', availability: false }], false, false,
  ]);
});

test('RDFa that is not a Product is not read, nor a Product that is another item\'s property', () => {
  assert.deepEqual(read(`<div ${VOCAB} typeof="WebPage"><span property="name">x</span></div>`), { products: [], visits: 0, limited: false });
  const list = read(`<ul ${VOCAB} typeof="ItemList"><li property="itemListElement" typeof="Product"><span property="name">A</span></li></ul>`);
  assert.deepEqual(list.products, [], 'a category page\'s list is not read');
  const main = read(`<div ${VOCAB} typeof="ItemPage"><div property="mainEntity" typeof="Product"><span property="name">A</span>${OFFER}</div></div>`);
  assert.equal(main.products.length, 1, 'the mainEntity of a top-level item is read, as in JSON-LD');
  const unenclosed = read(`<div ${VOCAB} property="about" typeof="Product"><span property="name">A</span>${OFFER}</div>`);
  assert.deepEqual(unenclosed.products, [], 'a Product with property and typeof that no item encloses describes the document');
});

test('subjects follow RDFa Core 1.1 (7.5, step 5): property with resource and no content keeps the item\'s subject', () => {
  const [kept] = read(`<div ${PRODUCT}><div property="image" resource="/a.jpg"><span property="name">P</span></div>${OFFER}</div>`).products;
  assert.deepEqual([kept.image, kept.name], [true, true], 'step 5.1: the name inside is still the Product\'s');
  const [linked] = read(`<div ${PRODUCT}><a property="url" href="/p"><span property="name">P</span></a></div>`).products;
  assert.equal(linked.name, true, 'property with href and no content: step 5.1 too');
  const [withContent] = read(`<div ${PRODUCT}><div property="image" resource="/a.jpg" content="x"><span property="name">P</span></div></div>`).products;
  assert.equal(withContent.name, false, 'with content, step 5.2: the resource is the subject inside');
  for (const element of ['<a href="/p"><span property="name">P</span></a>', '<div resource="#p"><span property="name">P</span></div>',
    '<object src="/p"><span property="name">P</span></object>']) {
    const [item] = read(`<div ${PRODUCT}>${element}${OFFER}</div>`).products;
    assert.equal(item.name, false, `${element}: an IRI without property starts a new subject (step 5.2)`);
  }
});

test('a page whose visits run out before its last item is limited', () => {
  // The Product costs its typeof (1) and its children; a second item past the budget is not read.
  const body = (/** @type {number} */ children) => `<div ${PRODUCT}>${'<b></b>'.repeat(children)}</div><i ${VOCAB} typeof="Thing"></i>`;
  assert.deepEqual([read(body(MAX_VISITS - 2)).visits, read(body(MAX_VISITS - 2)).limited], [MAX_VISITS, false], 'every item read');
  const spent = read(body(MAX_VISITS - 1));
  assert.deepEqual([spent.visits, spent.limited, spent.products.length], [MAX_VISITS, true, 1]);
});

test('property names from the page cannot replace @type or reach a prototype', () => {
  const hostile = read(`<div ${PRODUCT}><meta property="@type" content="Thing"><meta property="__proto__ constructor @id" content="x">
<span property="name">P</span>${OFFER}</div>`);
  assert.deepEqual(hostile.products.map((item) => [item.name, item.offers.length]), [[true, 1]]);
  assert.equal(/** @type {Record<string, unknown>} */ ({}).constructor, Object);
});

test('a product the page also gives in JSON-LD or microdata, by name or url, is left out', () => {
  const body = `<div ${PRODUCT}><span property="name">Dinner  PLATE</span><link property="url" href="/plate">${OFFER}</div>`;
  assert.equal(read(body, [{ name: 'dinner plate', url: null }]).products.length, 0, 'the same name');
  assert.equal(read(body, [{ name: null, url: `${PAGE}` }]).products.length, 0, 'the same url');
  assert.equal(read(body, [{ name: 'Side plate', url: 'https://example.test/side' }]).products.length, 1);
});

test('caps: 20 products, 200 top-level items, nesting depth and tokens, each named rdfa in limits_reached', () => {
  const many = read(Array.from({ length: 25 }, (_, i) => `<div ${PRODUCT}><span property="name">P${i}</span>${OFFER}</div>`).join('\n'));
  assert.deepEqual([many.products.length, many.limited], [20, false], '20 products is a cap of the record, not of the reading');
  const lateBody = `<div ${VOCAB}>${'<i typeof="Thing"></i>'.repeat(MAX_ITEMS)}<div typeof="Product"><span property="name">P</span></div></div>`;
  const late = read(lateBody);
  assert.deepEqual([late.products.length, late.limited], [0, true], 'items past the 200th are not read');
  assert.ok(limitsOf(lateBody).includes('rdfa'));
  const deepBody = `<div ${PRODUCT}><span property="name">P</span>${'<div property="isRelatedTo" typeof="Thing">'.repeat(MAX_DEPTH + 14)}${'</div>'.repeat(MAX_DEPTH + 14)}</div>`;
  const deep = read(deepBody);
  assert.deepEqual([deep.products.length, deep.limited], [1, true]);
  assert.ok(limitsOf(deepBody).includes('rdfa'));
  const tokenBody = `<div ${PRODUCT}><span property="${'x '.repeat(MAX_TOKENS)}name">P</span></div>`;
  const tokens = read(tokenBody);
  assert.deepEqual([tokens.products[0].name, tokens.limited], [false, true], 'only the first 32 tokens are read');
  assert.ok(limitsOf(tokenBody).includes('rdfa'));
  assert.deepEqual(read(`<div ${PRODUCT}><span property="${'x '.repeat(MAX_TOKENS - 1)}name">P</span></div>`).products[0].name, true);
  assert.deepEqual(limitsOf(`<div ${PRODUCT}><span property="name">P</span>${OFFER}</div>`), [], 'a plain product page reaches no cap');
});

test('the work is bounded: nested properties whose text values contain one another stop at the page\'s visits', () => {
  // Each property element's text value walks the elements inside it: n nested ones cost n × n / 2 visits unbounded.
  const nested = (/** @type {number} */ n) => `<div ${PRODUCT}>${'<span property="description">'.repeat(n)}${'</span>'.repeat(n)}</div>`;
  const small = read(nested(10));
  assert.equal(small.limited, false);
  const body = nested(20_000);
  const large = read(body);
  assert.deepEqual([large.visits, large.limited, large.products.length], [MAX_VISITS, true, 1]);
  assert.ok(limitsOf(body).includes('rdfa'));
});

test('a hostile page is read in linear time', () => {
  // Without the budget, 20,000 nested property elements took about 14 s of CPU (10,000 took 3.4 s); with it the reading
  // takes under 0.1 s. The document is parsed before the timing, so only the reading is timed.
  const document = documentOf(`<div ${PRODUCT}>${'<span property="description">'.repeat(20_000)}${'</span>'.repeat(20_000)}</div>`);
  assertWithin(cpuMs(() => readRdfa(document, PAGE, [], PAGE)), 2000, '20,000 nested RDFa properties');
  // A huge typeof or property on many elements is parsed once each, up to its first 32 tokens.
  const tokens = documentOf(`<div ${PRODUCT}>${`<i property="${'a '.repeat(5_000)}" typeof="${'Thing '.repeat(5_000)}"></i>`.repeat(200)}</div>`);
  let result = /** @type {ReturnType<typeof readRdfa>|null} */ (null);
  assertWithin(cpuMs(() => { result = readRdfa(tokens, PAGE, [], PAGE); }), 2000, '200 elements with 5,000 tokens in typeof and property');
  assert.equal(result?.limited, true);
});
