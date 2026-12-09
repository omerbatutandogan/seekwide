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
  assert.deepEqual(read('<div typeof="ex:Product"><span property="ex:name">P</span></div>').products, [], 'a prefix that is not schema.org\'s');
  const prefixedName = read(`<div ${PRODUCT}><span property="schema:name">P</span>${OFFER}</div>`);
  assert.equal(prefixedName.products[0].name, true, 'a CURIE under a vocab is read through its prefix (RDFa Core 1.1, section 9)');
});

test('CURIEs: schema: from RDFa\'s initial context, and prefixes a prefix attribute maps to schema.org', () => {
  const body = (/** @type {string} */ prefix, /** @type {string} */ name) => `<div ${prefix} typeof="${name}:Product"><span property="${name}:name">P</span>
<div rel="${name}:offers"><div typeof="${name}:Offer"><meta property="${name}:price" content="1"></div></div></div>`;
  const named = (/** @type {string} */ html) => read(html).products.map((item) => [item.name, item.offers.length]);
  assert.deepEqual(named(body('', 'schema')), [[true, 1]], 'no vocab and no prefix attribute');
  assert.deepEqual(named(body('', 'SCHEMA')), [[true, 1]], 'prefixes are compared case-insensitively');
  for (const iri of ['https://schema.org/', 'http://schema.org/', 'https://schema.org', 'http://www.schema.org/']) {
    assert.deepEqual(named(body(`prefix="s: ${iri}"`, 's')), [[true, 1]], iri);
  }
  assert.deepEqual(named(body('prefix="ex: https://example.test/ s: https://schema.org/"', 's')), [[true, 1]], 'one of several');
  assert.deepEqual(named(body('', 's')), [], 'a prefix nothing declares');
  assert.deepEqual(named(body('prefix="schema: https://example.test/terms#"', 'schema')), [], 'schema: mapped elsewhere');
  assert.deepEqual(named(`<section prefix="schema: https://example.test/"><div prefix="schema: https://schema.org/">${body('', 'schema')}</div></section>`),
    [[true, 1]], 'the nearest prefix attribute wins');
  assert.deepEqual(named(`<section prefix="s: https://schema.org/"><div prefix="s: https://example.test/">${body('', 's')}</div></section>`), []);
});

// Google's product snippet page (read on 2026-12-09) gives each example in RDFa too, written with the schema: prefix
// and items nested with rel. These are minimal forms of its three RDFa examples.
const ANVIL_REVIEW = `<div typeof="schema:Product">
  <div rel="schema:review"><div typeof="schema:Review">
    <div rel="schema:reviewRating"><div typeof="schema:Rating"><div property="schema:ratingValue" content="4"></div></div></div>
    <div rel="schema:author"><div typeof="schema:Person"><div property="schema:name" content="Fred"></div></div></div>
  </div></div>
  <div property="schema:name" content="Executive Anvil"></div>
  <div property="schema:description" content="Sleek."></div>
  <div rel="schema:aggregateRating"><div typeof="schema:AggregateRating">
    <div property="schema:reviewCount" content="89"></div><div property="schema:ratingValue" content="4.4"></div>
  </div></div>
</div>`;
const PROS_CONS = `<div typeof="schema:Product"><div property="schema:name" content="Cheese knife"></div>
  <div rel="schema:review"><div typeof="schema:Review">
    <div rel="schema:positiveNotes"><div typeof="schema:ItemList"><div rel="schema:itemListElement">
      <div typeof="schema:ListItem"><div property="schema:position" content="1"></div><div property="schema:name" content="Sharp"></div></div>
      <div typeof="schema:ListItem"><div property="schema:position" content="2"></div><div property="schema:name" content="Light"></div></div>
    </div></div></div>
  </div></div>
</div>`;
const AGGREGATOR = `<div typeof="schema:Product">
  <div rel="schema:aggregateRating"><div typeof="schema:AggregateRating">
    <div property="schema:reviewCount" content="89"></div><div property="schema:ratingValue" content="4.4"></div>
  </div></div>
  <div rel="schema:image" resource="https://example.test/4x3.jpg"></div>
  <div property="schema:mpn" content="925872"></div>
  <div property="schema:name" content="Executive Anvil"></div>
  <div property="schema:description" content="Sleek."></div>
  <div rel="schema:brand"><div typeof="schema:Brand"><div property="schema:name" content="ACME"></div></div></div>
  <div rel="schema:offers"><div typeof="schema:AggregateOffer">
    <div property="schema:offerCount" content="5"></div><div property="schema:lowPrice" content="119.99"></div>
    <div property="schema:highPrice" content="199.99"></div><div property="schema:priceCurrency" content="USD"></div>
    <div rel="schema:url" resource="https://example.test/anvil"></div>
  </div></div>
</div>`;

test('Google\'s three RDFa examples are read: schema: CURIEs, and items nested with a rel that hangs', () => {
  const [review] = read(ANVIL_REVIEW).products;
  assert.deepEqual([review.name, review.description, review.review, review.rating, review.offers], [true, true, true, { rating_value: true, count: true }, []]);
  const [prosCons] = read(PROS_CONS).products;
  assert.deepEqual([prosCons.name, prosCons.review], [true, true]);
  const aggregator = read(AGGREGATOR);
  assert.deepEqual(aggregator.products, [{
    variant: false, name: true, image: true, description: true, brand: true, identifier: true, review: false,
    rating: { rating_value: true, count: true },
    offers: [{ kind: 'AggregateOffer', price: '119.99', price_number: true, price_value: 119.99, currency: 'USD', availability: false }],
    line: 2,
  }]);
  assert.equal(aggregator.limited, false);
  assert.deepEqual(limitsOf(AGGREGATOR), []);
  // Each nested item is the object of its rel, so none is a top-level item: only the Product is read.
  assert.equal(read(`${ANVIL_REVIEW}${PROS_CONS}${AGGREGATOR}`).products.length, 3);
});

test('rel (RDFa Core 1.1, section 7.5, steps 6 and 11): its object is the IRI, the item its typeof starts, or each item a hanging rel meets next', () => {
  const offers = (/** @type {string} */ inner) => read(`<div ${PRODUCT}><span property="name">P</span>${inner}</div>`).products[0]?.offers.length;
  assert.equal(offers('<div rel="schema:offers" typeof="Offer"><meta property="price" content="1"></div>'), 1, 'rel and typeof on one element');
  assert.equal(offers('<div rel="schema:offers"><div typeof="Offer"></div><div typeof="Offer"></div></div>'), 2, 'every child that starts a subject');
  assert.equal(offers('<div rel="schema:offers"><section><span><div typeof="Offer"></div></span></section></div>'), 1, 'through elements that do nothing');
  assert.equal(offers('<div rel="schema:offers"><div property="description">D<div typeof="Offer"></div></div></div>'), 0,
    'an element with property completes the rel first (its subject is the item), so the Offer below is no object');
  assert.equal(offers('<div rel="schema:offers"><div property="itemOffered" typeof="Offer"></div></div>'), 0, 'property with typeof keeps the item\'s subject (step 5.1)');
  assert.equal(offers('<div rel="schema:offers"><div rel="schema:isRelatedTo"><div typeof="Offer"></div></div></div>'), 0, 'an inner rel takes the item');
  assert.equal(offers('<div rev="offers" typeof="Offer"></div>'), 0, 'rev is not read');
  const [linked] = read(`<div ${PRODUCT}><span property="name">P</span><div rel="schema:image" resource="/a.jpg"><span property="sku">S</span></div></div>`).products;
  assert.deepEqual([linked.image, linked.identifier], [true, false], 'rel with resource: the descendants describe that resource');
  const [hanging] = read(`<div ${PRODUCT}><div rel="schema:brand"><span property="name">P</span></div></div>`).products;
  assert.equal(hanging.name, true, 'below a rel that hangs, properties stay the item\'s');
  const main = read(`<div ${VOCAB} typeof="ItemPage"><div rel="schema:mainEntity"><div typeof="Product"><span property="name">A</span>${OFFER}</div></div></div>`);
  assert.equal(main.products.length, 1, 'the mainEntity of a top-level item, nested as with property');
  const termMain = read(`<div ${VOCAB} typeof="WebPage"><div rel="mainEntity"><div typeof="Product"><span property="name">A</span>${OFFER}</div></div></div>`);
  assert.equal(termMain.products.length, 1, 'a rel of terms is not read, so the Product is a top-level item, read once');
  const related = `<div ${PRODUCT}><span property="name">P</span><div typeof="Product" rel="schema:isRelatedTo"><span property="name">Q</span></div></div>`;
  assert.equal(read(related).products.length, 1, 'a Product that is the rel object of an item is not a top-level item');
  // Without an item around it, the rel's subject is the document: the Product stays a top-level item, as in 0.20.0.
  assert.equal(read(`<div ${PRODUCT} rel="schema:isRelatedTo"><span property="name">P</span></div>`).products.length, 1);
  assert.equal(read(`<body ${VOCAB}><div rel="schema:mainEntity"><div typeof="Product"><span property="name">P</span></div></div></body>`).products.length, 1);
});

test('rel of plain HTML link types (nofollow, noopener, tooltip) is not read, so a Product with or below one is read as in 0.20.0', () => {
  const item = `<span property="name">X</span>${OFFER}`;
  for (const body of [
    `<a ${VOCAB} href="/p" rel="nofollow" typeof="Product">${item}</a>`,
    `<div ${VOCAB}><a href="/p" rel="nofollow sponsored" typeof="Product">${item}</a></div>`,
    `<div ${VOCAB}><a rel="noopener"><div typeof="Product">${item}</div></a></div>`,
    `<div ${VOCAB}><span rel="tooltip"><div typeof="Product">${item}</div></span></div>`,
    `<body ${VOCAB}><div rel="mainEntity"><div typeof="Product">${item}</div></div></body>`,
    `<div ${VOCAB} typeof="ItemList"><a href="/p" rel="nofollow" typeof="Product">${item}</a></div>`,
  ]) {
    assert.deepEqual(read(body).products.map((product) => [product.name, product.offers.length]), [[true, 1]], body);
  }
  assert.equal(read('<div rel="nofollow"><div typeof="https://schema.org/Product"><span property="https://schema.org/name">P</span></div></div>').products.length, 1,
    'without a vocab too');
  const [plain] = read(`<div ${PRODUCT}><span property="name">P</span><div rel="offers" typeof="Offer"></div><a rel="image" href="/a.jpg">a</a></div>`).products;
  assert.deepEqual([plain.offers.length, plain.image], [0, false], 'terms in rel are no properties either');
});

test('rel with property (HTML+RDFa 1.1, section 3.1): terms in rel are dropped; a CURIE rel takes the IRI, property the text', () => {
  const body = `<div ${PRODUCT}><a property="url" rel="nofollow" href="/plate"><span property="name">Plate</span></a></div>`;
  assert.equal(read(body, [{ name: null, url: 'https://example.test/plate' }]).products.length, 0, 'the url is still the IRI, as without rel');
  assert.equal(read(body, [{ name: 'plate', url: null }]).products.length, 0, 'and the name inside is still the item\'s (step 5.1)');
  const both = `<div ${PRODUCT}><a property="name" rel="schema:url" href="/plate">Plate</a></div>`;
  assert.equal(read(both, [{ name: 'plate', url: null }]).products.length, 0, 'the name is the text, not the IRI');
  assert.equal(read(both, [{ name: null, url: 'https://example.test/plate' }]).products.length, 0, 'the url is the IRI');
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
  const viaRel = read(`<div ${VOCAB} prefix="__proto__: https://schema.org/ constructor: https://schema.org/" typeof="__proto__:Product">
<div rel="@type __proto__ schema:__proto__ constructor:toString" resource="/x"></div><span property="constructor:name">P</span>${OFFER}</div>`);
  assert.deepEqual(viaRel.products.map((item) => [item.name, item.offers.length]), [[true, 1]], 'prefix and rel names from the page');
  assert.equal(/** @type {Record<string, unknown>} */ ({}).constructor, Object);
  assert.equal(/** @type {Record<string, unknown>} */ ({}).toString, Object.prototype.toString);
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
  const relDeepBody = `<div ${PRODUCT}><span property="name">P</span>${'<div rel="schema:isRelatedTo"><div typeof="Thing">'.repeat(MAX_DEPTH + 14)}${'</div>'.repeat(2 * (MAX_DEPTH + 14))}</div>`;
  assert.deepEqual([read(relDeepBody).products.length, read(relDeepBody).limited], [1, true], 'items nested with rel count toward the depth');
  assert.ok(limitsOf(relDeepBody).includes('rdfa'));
  const relTokens = read(`<div ${PRODUCT}><span property="name">P</span><div rel="${'ex:x '.repeat(MAX_TOKENS)}schema:offers" typeof="Offer"></div></div>`);
  assert.deepEqual([relTokens.products[0].offers.length, relTokens.limited], [0, true], 'the first 32 tokens of a rel');
  const prefixTokens = read(`<div prefix="${'a: https://example.test/ '.repeat(MAX_TOKENS / 2)}s: https://schema.org/" typeof="s:Product"></div>`);
  assert.deepEqual([prefixTokens.products, prefixTokens.limited], [[], false], 'the first 32 tokens of a prefix; nothing else read when no Product is named');
  // Prefixes mapped to schema.org, 16 more at each level: at most 32 are kept at one element.
  const level = (/** @type {number} */ n) => `<div prefix="${Array.from({ length: 16 }, (_, i) => `p${n}x${i}: https://schema.org/`).join(' ')}">`;
  const manyPrefixes = read(`${Array.from({ length: 3 }, (_, n) => level(n)).join('')}<div typeof="schema:Product"><span property="p0x0:name">P</span></div>${'</div>'.repeat(3)}`);
  assert.deepEqual([manyPrefixes.products.map((item) => item.name), manyPrefixes.limited], [[true], true]);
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

test('a hostile page of rels and prefixes is read in linear time', () => {
  // 20,000 nested rels that hang, each met by the next, with an item at the bottom; then 20,000 nested items each a
  // rel's object (the depth cap stops them); then 2,000 nested elements each mapping 16 prefixes to schema.org and
  // carrying 1,000 more tokens. Each takes under 0.1 s here.
  const hanging = documentOf(`<div ${PRODUCT}>${'<div rel="schema:isRelatedTo">'.repeat(20_000)}<div typeof="Offer"></div>${'</div>'.repeat(20_000)}</div>`);
  assertWithin(cpuMs(() => readRdfa(hanging, PAGE, [], PAGE)), 2000, '20,000 nested hanging rels');
  const items = documentOf(`<div ${PRODUCT}>${'<div rel="schema:isRelatedTo"><div typeof="Thing">'.repeat(10_000)}${'</div>'.repeat(20_000)}</div>`);
  let result = /** @type {ReturnType<typeof readRdfa>|null} */ (null);
  assertWithin(cpuMs(() => { result = readRdfa(items, PAGE, [], PAGE); }), 2000, '10,000 items nested with rel');
  assert.equal(result?.limited, true);
  const pairs = Array.from({ length: 16 }, (_, i) => `p${i}: https://schema.org/`).join(' ');
  const prefixes = documentOf(`${`<div prefix="${pairs} ${'q: x '.repeat(500)}">`.repeat(2_000)}<div typeof="p1:Product"><span property="p2:name">P</span></div>${'</div>'.repeat(2_000)}`);
  assertWithin(cpuMs(() => { result = readRdfa(prefixes, PAGE, [], PAGE); }), 2000, '2,000 nested elements with long prefix attributes');
  assert.deepEqual([result?.products.length, result?.limited], [1, true]);
});
