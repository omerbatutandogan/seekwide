import assert from 'node:assert/strict';
import { test } from 'node:test';

import { SITE, makePage } from '../../helpers/factories.js';
import { extractHtml } from '../../../plugin/server/src/extract/html.js';
import { parseJsonLd } from '../../../plugin/server/src/extract/jsonld.js';
import { audit } from './helpers.js';

/** A page whose JSON-LD blocks are `data`, read by the real parser. @param {string} path @param {...unknown} data */
const page = (path, ...data) => makePage({ url: `${SITE}${path}`, jsonld: data.map((item, index) => parseJsonLd(JSON.stringify(item), 3 + index)) });

const OFFER = { '@type': 'Offer', price: '14.00', priceCurrency: 'GBP', availability: 'https://schema.org/InStock' };
const FULL = {
  '@context': 'https://schema.org', '@type': 'Product', name: 'Dinner plate', image: [`${SITE}/plate.jpg`],
  description: 'A stoneware plate.', brand: { '@type': 'Brand', name: 'Acme' }, sku: 'PL-1', offers: OFFER,
};

/** @param {unknown} data */
const productsOf = (data) => parseJsonLd(JSON.stringify(data), 1).products ?? [];

test('a Product is read with its offers, also in @graph, as mainEntity and co-typed', () => {
  assert.deepEqual(productsOf(FULL), [{
    variant: false, name: true, image: true, description: true, brand: true, identifier: true, review: false, rating: null,
    offers: [{ kind: 'Offer', price: '14.00', price_number: true, price_value: 14, currency: 'GBP', availability: true }],
  }]);
  assert.equal(productsOf({ '@graph': [{ '@type': 'WebPage' }, { ...FULL, '@type': 'schema:Product' }] }).length, 1);
  assert.equal(productsOf({ '@type': 'ItemPage', mainEntity: FULL }).length, 1);
  assert.equal(productsOf({ ...FULL, '@type': ['Product', 'Book'] }).length, 1);
  assert.deepEqual(productsOf('not json'), []);
  assert.deepEqual(parseJsonLd('not json', 1).products, []);
});

test('a Product inside a list, a related item or an offer is not read', () => {
  const list = { '@type': 'ItemList', itemListElement: [{ '@type': 'ListItem', position: 1, item: { '@type': 'Product', name: 'A' } }] };
  assert.deepEqual(productsOf(list), []);
  assert.equal(productsOf({ ...FULL, isRelatedTo: { '@type': 'Product', name: 'Cup' } }).length, 1);
  assert.deepEqual(productsOf({ '@type': 'Offer', itemOffered: { '@type': 'Product', name: 'A' } }), []);
});

test('the variants of a ProductGroup are read and take the group\'s brand, description, rating and review', () => {
  // Shaped like the markup a shop platform writes on a product page with variants.
  const group = {
    '@context': 'https://schema.org/', '@type': 'ProductGroup', name: 'Dinner plate', description: 'Stoneware.',
    brand: { '@type': 'Brand', name: 'Acme' }, aggregateRating: { '@type': 'AggregateRating', ratingValue: 4.5, reviewCount: 8 },
    hasVariant: [
      { '@type': 'Product', name: 'Dinner plate - Moss', image: `${SITE}/moss.jpg`, sku: 'PL-M', offers: OFFER },
      { '@type': 'Product', name: 'Dinner plate - Oat', image: `${SITE}/oat.jpg`, sku: 'PL-O', offers: { ...OFFER, price: '52.00' } },
    ],
  };
  const variants = productsOf(group);
  assert.equal(variants.length, 2, 'the group is not a unit; each variant is');
  assert.deepEqual(variants.map((item) => [item.variant, item.description, item.brand, item.rating]),
    [[true, true, true, { rating_value: true, count: true }], [true, true, true, { rating_value: true, count: true }]]);
  const own = productsOf({ ...group, hasVariant: [{ '@type': 'Product', name: 'X', description: '', brand: 'Other' }] });
  assert.deepEqual([own[0].description, own[0].brand], [false, true], 'a variant\'s own value is read as written');
});

test('a variant given at the top level and named by @id in hasVariant is read once, with its group', () => {
  const graph = { '@graph': [
    { '@type': 'Product', '@id': '#moss', name: 'Moss', offers: OFFER },
    { '@type': 'ProductGroup', name: 'Plate', brand: 'Acme', hasVariant: [{ '@id': '#moss' }] },
  ] };
  const [moss, ...rest] = productsOf(graph);
  assert.deepEqual([moss.variant, moss.brand, rest.length], [true, true, 0]);
});

test('offers: priceSpecification, AggregateOffer, @id references and the form of the price', () => {
  const [spec] = productsOf({ ...FULL, offers: { '@type': 'Offer', priceSpecification: { '@type': 'UnitPriceSpecification', price: 9.99, priceCurrency: 'AUD' } } });
  assert.deepEqual(spec.offers, [{ kind: 'Offer', price: '9.99', price_number: true, price_value: 9.99, currency: 'AUD', availability: false }]);
  const [both] = productsOf({ ...FULL, offers: { '@type': 'Offer', price: 5, priceCurrency: 'EUR', priceSpecification: { price: 9, priceCurrency: 'USD' } } });
  assert.deepEqual([both.offers[0].price, both.offers[0].currency], ['5', 'EUR'], 'offers.price wins over priceSpecification, as Google says');
  const [aggregate] = productsOf({ ...FULL, offers: { '@type': 'AggregateOffer', lowPrice: '10', highPrice: '20', priceCurrency: 'USD' } });
  assert.deepEqual(aggregate.offers, [{ kind: 'AggregateOffer', price: '10', price_number: true, price_value: 10, currency: 'USD', availability: false }]);
  const [ref] = productsOf({ '@graph': [{ ...FULL, offers: { '@id': '#offer' } }, { ...OFFER, '@id': '#offer' }] });
  assert.equal(ref.offers[0].price, '14.00');
  for (const [price, plain] of [['£14', false], ['14,99', false], ['1,299.00', false], [' 14.5 ', true], [-3, false], [0, true]]) {
    const [item] = productsOf({ ...FULL, offers: { ...OFFER, price } });
    assert.equal(item.offers[0].price_number, plain, String(price));
  }
});

test('a complete product passes every check; a page without Product markup is no unit', () => {
  for (const id of ['seo.product.required_missing', 'seo.product.price_missing', 'seo.product.price_format', 'seo.product.currency_missing', 'seo.product.merchant_fields_missing']) {
    const { stat } = audit(id, { pages: [page('/products/plate', FULL), page('/', { '@type': 'Organization', name: 'Acme' })] });
    assert.deepEqual([stat.applicable, stat.failed], [1, 0], id);
  }
  const rated = { ...FULL, aggregateRating: { '@type': 'AggregateRating', ratingValue: '4.4', ratingCount: 12 } };
  const { stat } = audit('seo.product.rating_incomplete', { pages: [page('/p', rated), page('/q', FULL)] });
  assert.deepEqual([stat.applicable, stat.failed], [1, 0], 'a product without a rating is no unit');
});

test('seo.product.required_missing: no name, or none of offers, review and aggregateRating', () => {
  const { stat, findings } = audit('seo.product.required_missing', { pages: [
    page('/a', { '@type': 'Product', offers: OFFER }),
    page('/b', { '@type': 'Product', name: 'Plate' }),
    page('/c', { '@type': 'Product', name: 'Plate', review: { '@type': 'Review', author: { '@type': 'Person', name: 'Ada' } } }),
  ] });
  assert.deepEqual([stat.applicable, stat.failed], [3, 2]);
  assert.equal(findings[0].severity, 'medium');
  assert.deepEqual(findings.map((finding) => [finding.url, finding.evidence.observed]), [
    [`${SITE}/a`, { missing: ['name'], variant: false }],
    [`${SITE}/b`, { missing: ['offers, review or aggregateRating'], variant: false }],
  ]);
  assert.equal(findings[0].selector, 'script[type="application/ld+json"] product[1]');
  assert.equal(findings[0].line, 3);
});

test('the products of a page are counted across its blocks, so each has its own finding', () => {
  const { stat, findings } = audit('seo.product.required_missing', { pages: [page('/p', { '@type': 'Product', name: 'A' }, { '@type': 'Product', name: 'B' })] });
  assert.deepEqual([stat.applicable, stat.failed], [2, 2]);
  assert.deepEqual(findings.map((finding) => [finding.selector, finding.line]), [
    ['script[type="application/ld+json"] product[1]', 3], ['script[type="application/ld+json"] product[2]', 4],
  ]);
  assert.notEqual(findings[0].id, findings[1].id);
});

test('seo.product.price_missing: an Offer without a price, an AggregateOffer without lowPrice', () => {
  const { stat, findings } = audit('seo.product.price_missing', { pages: [page('/p', { ...FULL, offers: [
    OFFER, { '@type': 'Offer', priceCurrency: 'GBP' }, { '@type': 'AggregateOffer', highPrice: 20, priceCurrency: 'GBP' },
  ] })] });
  assert.deepEqual([stat.applicable, stat.failed], [3, 2]);
  assert.deepEqual(findings.map((finding) => [finding.selector, finding.evidence.expected]), [
    ['script[type="application/ld+json"] product[1] offer[2]', 'A price or priceSpecification.price'],
    ['script[type="application/ld+json"] product[1] offer[3]', 'A lowPrice'],
  ]);
  assert.equal(audit('seo.product.price_missing', { pages: [page('/q', { '@type': 'Product', name: 'Plate', review: { '@type': 'Review' } })] }).stat.applicable, 0, 'a product without offers has no offer units');
});

test('seo.product.price_format: a symbol, a comma or a separator in the price; a price of 0 is valid', () => {
  const { stat, findings } = audit('seo.product.price_format', { pages: [page('/p', { ...FULL, offers: [
    { ...OFFER, price: '£14' }, { ...OFFER, price: '14,99' }, { ...OFFER, price: 14.99 }, { ...OFFER, price: '0' }, { '@type': 'Offer' },
  ] })] });
  assert.deepEqual([stat.applicable, stat.failed], [4, 2], 'an offer without a price is price_missing\'s');
  assert.deepEqual(findings.map((finding) => finding.evidence.observed), [{ kind: 'Offer', price: '£14' }, { kind: 'Offer', price: '14,99' }]);
  assert.equal(findings[0].severity, 'low');
});

test('seo.product.currency_missing: no priceCurrency, or not three letters', () => {
  const { stat, findings } = audit('seo.product.currency_missing', { pages: [page('/p', { ...FULL, offers: [
    OFFER, { ...OFFER, priceCurrency: undefined }, { ...OFFER, priceCurrency: '£' }, { ...OFFER, priceCurrency: 'try' }, { '@type': 'Offer' },
  ] })] });
  assert.deepEqual([stat.applicable, stat.failed], [4, 2]);
  assert.deepEqual(findings.map((finding) => finding.evidence.observed.currency), [null, '£']);
});

test('seo.product.rating_incomplete: no ratingValue, or neither count', () => {
  const rating = (/** @type {Record<string, unknown>} */ value) => ({ ...FULL, aggregateRating: { '@type': 'AggregateRating', ...value } });
  const { stat, findings } = audit('seo.product.rating_incomplete', { pages: [
    page('/a', rating({ ratingValue: 4 })), page('/b', rating({ ratingCount: 3 })), page('/c', rating({ ratingValue: '60%', reviewCount: 2 })),
  ] });
  assert.deepEqual([stat.applicable, stat.failed], [3, 2]);
  assert.deepEqual(findings.map((finding) => finding.evidence.observed.missing), [['ratingCount or reviewCount'], ['ratingValue']]);
});

test('seo.product.merchant_fields_missing: information, for products with an Offer', () => {
  // Regression shape: a shop platform's product markup with an empty brand, sku null and mpn "".
  const thin = { '@type': 'Product', name: 'Chili flakes', description: 'Hot.', image: [`${SITE}/c.webp`], sku: null, mpn: '', brand: { '@type': 'Brand' },
    offers: [{ ...OFFER, priceCurrency: 'TRY', priceValidUntil: '' }, { ...OFFER, price: 0, availability: undefined }] };
  const { stat, findings } = audit('seo.product.merchant_fields_missing', { pages: [
    page('/a', thin), page('/b', FULL), page('/c', { ...FULL, offers: { '@type': 'AggregateOffer', lowPrice: 1, priceCurrency: 'USD' } }),
  ] });
  assert.deepEqual([stat.applicable, stat.failed], [2, 1], 'a product with only an AggregateOffer is no unit');
  assert.equal(findings[0].severity, 'info');
  assert.deepEqual(findings[0].evidence.observed, { missing: ['price above zero', 'availability', 'brand.name', 'sku, mpn, gtin or isbn'], variant: false });
});

test('a crawl made before rule set 0.2.8 skips the product checks', () => {
  const old = makePage({ url: `${SITE}/p`, jsonld: [{ ...parseJsonLd(JSON.stringify(FULL), 1), products: undefined }] });
  assert.equal(audit('seo.product.required_missing', { pages: [old] }).stat.status, 'skipped');
});

test('a Product that names its group in isVariantOf, by @id or inline, is a variant and takes the group\'s values', () => {
  const group = { '@type': 'ProductGroup', '@id': '#coat', name: 'Coat', description: 'Wool.', brand: { '@type': 'Brand', name: 'Acme' },
    aggregateRating: { '@type': 'AggregateRating', ratingValue: 4, ratingCount: 9 }, review: { '@type': 'Review' } };
  const variant = { '@type': 'Product', name: 'Small coat', image: `${SITE}/s.jpg`, sku: 'C-S', offers: OFFER };
  /** @param {import('../../../plugin/server/src/types.js').ProductSummary} item */
  const shared = (item) => [item.variant, item.description, item.brand, item.review, item.rating];
  const expected = [true, true, true, true, { rating_value: true, count: true }];
  // Shaped like Google's multi-page example "variants separate from ProductGroup".
  const byId = productsOf([group, { ...variant, isVariantOf: { '@id': '#coat' } }]);
  assert.deepEqual(byId.map(shared), [expected], 'the group is not a unit; the variant is, with its group\'s values');
  const inline = productsOf({ ...variant, isVariantOf: { ...group, '@id': undefined } });
  assert.deepEqual(inline.map(shared), [expected]);
  const unresolved = productsOf({ ...variant, isVariantOf: { '@id': '#elsewhere' } });
  assert.deepEqual(unresolved.map(shared), [[false, false, false, false, null]], 'a group not in the block gives nothing');
});

test('a variant that gives only its url is a link to another page, not a unit, only when the url is another page', () => {
  const group = { '@type': 'ProductGroup', '@id': '#coat', name: 'Coat', brand: 'Acme' };
  const variant = { '@type': 'Product', name: 'Small coat', offers: OFFER, isVariantOf: { '@id': '#coat' } };
  const pageUrl = `${SITE}/coat/blue`;
  /** @param {unknown} data */
  const on = (data) => parseJsonLd(JSON.stringify(data), 1, { pageUrl, baseUrl: pageUrl }).products ?? [];
  // Google's multi-page example lists the variants of the other page by their url only.
  const link = { '@type': 'Product', isVariantOf: { '@id': '#coat' }, url: `${SITE}/coat/green?size=small` };
  assert.equal(on([group, variant, link]).length, 1);
  assert.equal(on([group, variant, { ...link, url: '/coat/green' }]).length, 1, 'a relative url resolves against the page');
  assert.equal(on({ ...group, hasVariant: [variant, { '@type': 'Product', url: `${SITE}/coat/green` }] }).length, 1);
  // A variant whose url is this page, or that gives nothing, is a broken variant of this page and stays a unit.
  assert.equal(on([group, variant, { ...link, url: pageUrl }]).length, 2);
  assert.equal(on([group, variant, { '@type': 'Product', isVariantOf: { '@id': '#coat' } }]).length, 2);
  assert.equal(on({ ...group, hasVariant: [variant, { '@type': 'Product' }] }).length, 2);
  assert.equal(productsOf([group, variant, link]).length, 2, 'without the page\'s URL no variant is taken for a link');
  const { stat, findings } = audit('seo.product.required_missing', { pages: [makePage({ url: pageUrl, jsonld: [parseJsonLd(JSON.stringify([group, variant, { ...link, url: pageUrl }]), 3, { pageUrl })] })] });
  assert.deepEqual([stat.applicable, stat.failed, findings[0]?.evidence.observed], [2, 1, { missing: ['name', 'offers, review or aggregateRating'], variant: true }]);
});

test('a variant listed in hasVariant that also names its group in isVariantOf is read once', () => {
  const graph = { '@graph': [
    { '@type': 'ProductGroup', '@id': '#coat', name: 'Coat', brand: 'Acme', hasVariant: [{ '@id': '#small' }] },
    { '@type': 'Product', '@id': '#small', name: 'Small coat', isVariantOf: { '@id': '#coat' }, offers: OFFER },
  ] };
  assert.deepEqual(productsOf(graph).map((item) => [item.variant, item.brand]), [[true, true]]);
  const inline = { '@type': 'ProductGroup', '@id': '#coat', name: 'Coat', brand: 'Acme',
    hasVariant: [{ '@type': 'Product', name: 'Small coat', isVariantOf: { '@id': '#coat' }, offers: OFFER }] };
  assert.equal(productsOf(inline).length, 1);
});

test('seo.product.merchant_fields_missing: an isVariantOf variant whose group gives the brand and description passes', () => {
  const group = { '@type': 'ProductGroup', '@id': '#coat', name: 'Coat', description: 'Wool.', brand: { '@type': 'Brand', name: 'Acme' } };
  const variant = { '@type': 'Product', name: 'Small coat', image: `${SITE}/s.jpg`, sku: 'C-S', offers: OFFER, isVariantOf: { '@id': '#coat' } };
  const { stat } = audit('seo.product.merchant_fields_missing', { pages: [page('/coat', [group, variant])] });
  assert.deepEqual([stat.applicable, stat.failed], [1, 0]);
});

/** A page read from its HTML by the real extractor. @param {string} path @param {string} body */
const htmlPage = (path, body) => {
  const html = `<!doctype html><html><head><title>Plate</title></head><body>\n${body}\n</body></html>`;
  const out = extractHtml(html, { responseUrl: `${SITE}${path}`, siteHost: 'example.test', includeSubdomains: false });
  return makePage({
    url: `${SITE}${path}`, jsonld: out.jsonld, ...(out.microdata_products ? { microdata_products: out.microdata_products } : {}),
    ...(out.rdfa_products ? { rdfa_products: out.rdfa_products } : {}),
  });
};

const MICRODATA = `<div itemscope itemtype="https://schema.org/Product">
  <h1 itemprop="name">Dinner plate</h1>
  <img itemprop="image" src="/plate.jpg" alt="">
  <p itemprop="description">A stoneware plate.</p>
  <meta itemprop="sku" content="PL-1">
  <div itemprop="brand" itemscope itemtype="https://schema.org/Brand"><span itemprop="name">Acme</span></div>
  <div itemprop="aggregateRating" itemscope itemtype="https://schema.org/AggregateRating">
    <span itemprop="ratingValue">4.4</span> from <span itemprop="reviewCount">12</span> reviews
  </div>
  <div itemprop="offers" itemscope itemtype="https://schema.org/Offer">
    <span itemprop="price" content="14.00">£14.00</span><meta itemprop="priceCurrency" content="GBP">
    <link itemprop="availability" href="https://schema.org/InStock">
  </div>
</div>`;

test('microdata: a Product with an Offer, an AggregateRating and a nested Brand is read like JSON-LD', () => {
  const record = htmlPage('/plate', MICRODATA);
  assert.deepEqual(record.microdata_products, [{
    variant: false, name: true, image: true, description: true, brand: true, identifier: true, review: false,
    rating: { rating_value: true, count: true },
    offers: [{ kind: 'Offer', price: '14.00', price_number: true, price_value: 14, currency: 'GBP', availability: true }],
    line: 2,
  }]);
  for (const id of ['seo.product.required_missing', 'seo.product.price_missing', 'seo.product.price_format', 'seo.product.currency_missing', 'seo.product.rating_incomplete', 'seo.product.merchant_fields_missing']) {
    const { stat } = audit(id, { pages: [record] });
    assert.deepEqual([stat.applicable, stat.failed], [1, 0], id);
  }
  const brandItem = '<div itemprop="brand" itemscope itemtype="https://schema.org/Brand"><span itemprop="name">Acme</span></div>';
  assert.equal(htmlPage('/b', MICRODATA.replace(brandItem, '<span itemprop="brand">Acme</span>')).microdata_products?.[0].brand, true, 'a brand given as text');
  assert.equal(htmlPage('/c', MICRODATA.replace('<span itemprop="name">Acme</span>', '<span>Acme</span>')).microdata_products?.[0].brand, false, 'a Brand item without a name');
});

test('microdata: itemref, a ProductGroup with hasVariant, and a Product inside another item is not read', () => {
  const ref = htmlPage('/r', `<div itemscope itemtype="http://schema.org/Product" itemref="offer"><span itemprop="name">Plate</span></div>
<div id="offer" itemprop="offers" itemscope itemtype="http://schema.org/Offer"><meta itemprop="price" content="3"><meta itemprop="priceCurrency" content="EUR"></div>`);
  assert.deepEqual(ref.microdata_products?.map((item) => [item.name, item.offers.length, item.offers[0].price]), [[true, 1, '3']]);
  const group = htmlPage('/g', `<div itemscope itemtype="https://schema.org/ProductGroup"><meta itemprop="name" content="Coat"><meta itemprop="brand" content="Acme">
<div itemprop="hasVariant" itemscope itemtype="https://schema.org/Product"><meta itemprop="name" content="Small"></div>
<div itemprop="hasVariant" itemscope itemtype="https://schema.org/Product"><meta itemprop="name" content="Large"></div></div>`);
  assert.deepEqual(group.microdata_products?.map((item) => [item.variant, item.brand, item.line]), [[true, true, 3], [true, true, 4]]);
  const list = htmlPage('/l', '<ul itemscope itemtype="https://schema.org/ItemList"><li itemprop="itemListElement" itemscope itemtype="https://schema.org/Product"><span itemprop="name">A</span></li></ul>');
  assert.equal(list.microdata_products, undefined, 'a category page\'s list is not read');
  assert.equal(htmlPage('/n', '<p>No markup</p>').microdata_products, undefined);
});

test('microdata: a product the page also gives in JSON-LD, by name or url, is counted once', () => {
  const jsonld = `<script type="application/ld+json">${JSON.stringify(FULL)}</script>`;
  const both = htmlPage('/plate', `${jsonld}\n${MICRODATA.replace('Dinner plate', '  dinner   PLATE ')}`);
  assert.equal(both.microdata_products, undefined, 'the same name, letter case and spaces aside');
  assert.equal(audit('seo.product.required_missing', { pages: [both] }).stat.applicable, 1);
  const withUrl = MICRODATA.replace('Dinner plate', 'Plate').replace('<meta itemprop="sku"', `<link itemprop="url" href="${SITE}/plate"><meta itemprop="sku"`);
  const byUrl = htmlPage('/plate', `<script type="application/ld+json">${JSON.stringify({ ...FULL, url: '/plate' })}</script>\n${withUrl}`);
  assert.equal(byUrl.microdata_products, undefined, 'the same url');
  const other = htmlPage('/plate', `${jsonld}\n${MICRODATA.replace('Dinner plate', 'Side plate')}`);
  assert.equal(other.microdata_products?.length, 1, 'a different product is read');
});

test('microdata: a product the page gives in JSON-LD as a ProductGroup with variants is counted once', () => {
  const group = { '@context': 'https://schema.org', '@type': 'ProductGroup', name: 'Coat', url: `${SITE}/coat`, brand: 'Acme',
    hasVariant: [{ '@type': 'Product', name: 'Small coat', offers: OFFER }, { '@type': 'Product', name: 'Large coat', offers: OFFER }] };
  const record = htmlPage('/coat', `<script type="application/ld+json">${JSON.stringify(group)}</script>\n${MICRODATA.replace('Dinner plate', 'Coat')}`);
  assert.equal(record.microdata_products, undefined);
  assert.equal(audit('seo.product.required_missing', { pages: [record] }).stat.applicable, 2, 'the two JSON-LD variants');
});

test('microdata: a name and a price given twice on a complete page are not reported missing', () => {
  const twice = MICRODATA.replace('<h1 itemprop="name">Dinner plate</h1>', '<h1 itemprop="name">Dinner plate</h1><meta itemprop="name" content="Dinner plate">')
    .replace('<span itemprop="price" content="14.00">£14.00</span>', '<meta itemprop="price" content="14.00"><span itemprop="price">£14.00</span>');
  const record = htmlPage('/plate', twice);
  for (const id of ['seo.product.required_missing', 'seo.product.price_missing', 'seo.product.price_format']) {
    const { stat } = audit(id, { pages: [record] });
    assert.deepEqual([stat.applicable, stat.failed], [1, 0], id);
  }
});

test('seo.product.price_missing: a microdata offer without a price is reported with a microdata selector', () => {
  const record = htmlPage('/plate', MICRODATA.replace('<span itemprop="price" content="14.00">£14.00</span>', '<span>£14.00</span>'));
  const { stat, findings } = audit('seo.product.price_missing', { pages: [record] });
  assert.deepEqual([stat.applicable, stat.failed], [1, 1]);
  assert.equal(findings[0].selector, '[itemtype="https://schema.org/Product"] product[1] offer[1]');
  assert.equal(findings[0].line, 2);
});

test('page records saved before microdata was read still audit as before', () => {
  // A record of rule set 0.2.8 has no microdata_products; the checks read its JSON-LD products only.
  const saved = makePage({ url: `${SITE}/p`, jsonld: [parseJsonLd(JSON.stringify({ '@type': 'Product', name: 'Plate', offers: { '@type': 'Offer' } }), 3)] });
  assert.equal('microdata_products' in saved, false);
  for (const id of ['seo.product.required_missing', 'seo.product.price_missing', 'seo.product.merchant_fields_missing']) {
    const { stat } = audit(id, { pages: [saved] });
    assert.deepEqual([stat.status, stat.applicable, stat.failed], ['run', 1, id === 'seo.product.required_missing' ? 0 : 1], id);
  }
  assert.equal(audit('seo.product.price_missing', { pages: [saved] }).findings[0].selector, 'script[type="application/ld+json"] product[1] offer[1]');
});

// Google's product snippet page gives its examples in JSON-LD, Microdata and RDFa (read on 2026-12-09).
const RDFA = `<div vocab="https://schema.org/" typeof="Product">
  <h1 property="name">Dinner plate</h1>
  <img property="image" src="/plate.jpg" alt="">
  <p property="description">A stoneware plate.</p>
  <meta property="sku" content="PL-1">
  <div property="brand" typeof="Brand"><span property="name">Acme</span></div>
  <div property="aggregateRating" typeof="AggregateRating">
    <span property="ratingValue">4.4</span> from <span property="reviewCount">12</span> reviews
  </div>
  <div property="offers" typeof="Offer">
    <span property="price" content="14.00">£14.00</span><meta property="priceCurrency" content="GBP">
    <link property="availability" href="https://schema.org/InStock">
  </div>
</div>`;
const RDFA_SELECTOR = '[typeof="Product"] product[1]';

test('RDFa: a Product with an Offer, an AggregateRating and a nested Brand is read like JSON-LD and passes every check', () => {
  const record = htmlPage('/plate', RDFA);
  assert.deepEqual(record.rdfa_products, [{
    variant: false, name: true, image: true, description: true, brand: true, identifier: true, review: false,
    rating: { rating_value: true, count: true },
    offers: [{ kind: 'Offer', price: '14.00', price_number: true, price_value: 14, currency: 'GBP', availability: true }],
    line: 2,
  }]);
  assert.equal(record.microdata_products, undefined);
  for (const id of ['seo.product.required_missing', 'seo.product.price_missing', 'seo.product.price_format', 'seo.product.currency_missing', 'seo.product.rating_incomplete', 'seo.product.merchant_fields_missing']) {
    const { stat } = audit(id, { pages: [record] });
    assert.deepEqual([stat.applicable, stat.failed], [1, 0], id);
  }
});

test('RDFa: each failing case is reported with an RDFa selector and the line of the item\'s element', () => {
  const price = '<span property="price" content="14.00">£14.00</span>';
  const cases = /** @type {[string, string, string, Record<string, unknown>][]} */ ([
    ['seo.product.required_missing', RDFA.replace('<h1 property="name">Dinner plate</h1>', '<h1>Dinner plate</h1>'), RDFA_SELECTOR, { missing: ['name'], variant: false }],
    ['seo.product.price_missing', RDFA.replace(price, '<span>£14.00</span>'), `${RDFA_SELECTOR} offer[1]`, { kind: 'Offer' }],
    ['seo.product.price_format', RDFA.replace(price, '<span property="price">£14.00</span>'), `${RDFA_SELECTOR} offer[1]`, { kind: 'Offer', price: '£14.00' }],
    ['seo.product.currency_missing', RDFA.replace('<meta property="priceCurrency" content="GBP">', ''), `${RDFA_SELECTOR} offer[1]`, { currency: null }],
    ['seo.product.rating_incomplete', RDFA.replace('<span property="reviewCount">12</span>', '12'), RDFA_SELECTOR, { missing: ['ratingCount or reviewCount'] }],
    ['seo.product.merchant_fields_missing', RDFA.replace('<meta property="sku" content="PL-1">', ''), RDFA_SELECTOR, { missing: ['sku, mpn, gtin or isbn'], variant: false }],
  ]);
  for (const [id, body, selector, observed] of cases) {
    const { stat, findings } = audit(id, { pages: [htmlPage('/plate', body)] });
    assert.deepEqual([stat.applicable, stat.failed], [1, 1], id);
    assert.deepEqual([findings[0].selector, findings[0].line], [selector, 2], id);
    const evidence = /** @type {Record<string, unknown>} */ (findings[0].evidence.observed);
    for (const [key, value] of Object.entries(observed)) assert.deepEqual(evidence[key], value, `${id} ${key}`);
  }
});

test('RDFa: markup that is not a Product, or not under a schema.org vocab, is no unit', () => {
  const event = htmlPage('/e', '<div vocab="https://schema.org/" typeof="Event"><span property="name">Sale</span></div>');
  // A prefix that a prefix attribute maps to another vocabulary.
  const prefixed = htmlPage('/s', '<div prefix="schema: https://example.test/terms#" typeof="schema:Product"><div property="schema:name" content="Anvil"></div></div>');
  for (const record of [event, prefixed, htmlPage('/n', '<p>No markup</p>')]) {
    assert.equal(record.rdfa_products, undefined);
    assert.equal(audit('seo.product.required_missing', { pages: [record] }).stat.applicable, 0);
  }
});

test('RDFa: Google\'s shopping aggregator example, with schema: CURIEs and items nested with rel, is read and checked', () => {
  // A minimal form of the RDFa example on Google's product snippet page (read on 2026-12-09).
  const body = `<div typeof="schema:Product">
  <div property="schema:name" content="Executive Anvil"></div>
  <div rel="schema:image" resource="https://example.test/anvil.jpg"></div>
  <div property="schema:mpn" content="925872"></div>
  <div rel="schema:brand"><div typeof="schema:Brand"><div property="schema:name" content="ACME"></div></div></div>
  <div rel="schema:aggregateRating"><div typeof="schema:AggregateRating">
    <div property="schema:reviewCount" content="89"></div><div property="schema:ratingValue" content="4.4"></div>
  </div></div>
  <div rel="schema:offers"><div typeof="schema:AggregateOffer">
    <div property="schema:lowPrice" content="119.99"></div><div property="schema:priceCurrency" content="USD"></div>
  </div></div>
</div>`;
  const record = htmlPage('/anvil', body);
  assert.equal(record.rdfa_products?.length, 1);
  for (const id of ['seo.product.required_missing', 'seo.product.price_missing', 'seo.product.price_format', 'seo.product.currency_missing', 'seo.product.rating_incomplete']) {
    const { stat } = audit(id, { pages: [record] });
    assert.deepEqual([stat.applicable, stat.failed], [1, 0], id);
  }
  const nameless = htmlPage('/anvil', body.replace('<div property="schema:name" content="Executive Anvil"></div>', ''));
  const { findings } = audit('seo.product.required_missing', { pages: [nameless] });
  assert.deepEqual([findings[0].selector, findings[0].line, findings[0].evidence.observed], [RDFA_SELECTOR, 2, { missing: ['name'], variant: false }],
    'the same selector as a Product written with a vocab');
});

test('RDFa: a product the page also gives in JSON-LD or microdata, by name or url, is counted once', () => {
  const jsonld = `<script type="application/ld+json">${JSON.stringify(FULL)}</script>`;
  const both = htmlPage('/plate', `${jsonld}\n${RDFA.replace('Dinner plate', '  dinner   PLATE ')}`);
  assert.equal(both.rdfa_products, undefined, 'the same name, letter case and spaces aside');
  assert.equal(audit('seo.product.required_missing', { pages: [both] }).stat.applicable, 1);
  const withUrl = RDFA.replace('Dinner plate', 'Plate').replace('<meta property="sku"', `<link property="url" href="${SITE}/plate"><meta property="sku"`);
  const byUrl = htmlPage('/plate', `<script type="application/ld+json">${JSON.stringify({ ...FULL, url: '/plate' })}</script>\n${withUrl}`);
  assert.equal(byUrl.rdfa_products, undefined, 'the same url');
  const microdata = htmlPage('/plate', `${MICRODATA}\n${RDFA}`);
  assert.deepEqual([microdata.microdata_products?.length, microdata.rdfa_products], [1, undefined], 'the microdata one is read');
  assert.equal(audit('seo.product.required_missing', { pages: [microdata] }).stat.applicable, 1);
  const other = htmlPage('/plate', `${jsonld}\n${RDFA.replace('Dinner plate', 'Side plate')}`);
  assert.equal(other.rdfa_products?.length, 1, 'a different product is read');
});

test('RDFa: a product that shares only the url of a microdata product left out as the JSON-LD one is counted once', () => {
  // JSON-LD names the product, microdata gives the same name and a url, RDFa another name and that url.
  const jsonld = `<script type="application/ld+json">${JSON.stringify(FULL)}</script>`;
  const microdata = MICRODATA.replace('<meta itemprop="sku"', `<link itemprop="url" href="${SITE}/plate"><meta itemprop="sku"`);
  const rdfa = RDFA.replace('Dinner plate', 'Plate').replace('<meta property="sku"', '<link property="url" href="/plate"><meta property="sku"');
  const record = htmlPage('/plate', `${jsonld}\n${microdata}\n${rdfa}`);
  assert.deepEqual([record.microdata_products, record.rdfa_products], [undefined, undefined]);
  assert.equal(audit('seo.product.required_missing', { pages: [record] }).stat.applicable, 1);
});

test('RDFa: the products of a page are counted apart from its JSON-LD and microdata ones', () => {
  const nameless = RDFA.replace('<h1 property="name">Dinner plate</h1>', '');
  const record = htmlPage('/plate', `<script type="application/ld+json">${JSON.stringify({ '@type': 'Product', name: 'Cup' })}</script>\n${nameless}\n${nameless}`);
  const { findings } = audit('seo.product.required_missing', { pages: [record] });
  assert.deepEqual(findings.map((finding) => finding.selector).sort(),
    ['[typeof="Product"] product[1]', '[typeof="Product"] product[2]', 'script[type="application/ld+json"] product[1]']);
});
