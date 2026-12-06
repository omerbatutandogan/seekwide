import assert from 'node:assert/strict';
import { test } from 'node:test';

import { SITE, makePage } from '../../helpers/factories.js';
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
