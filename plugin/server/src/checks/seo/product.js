// Product markup: what Google's product snippet and merchant listing pages
// require of a Product and its offers, and what schema.org asks of a price.
// Pure.

/** @import { CheckContext, CheckDef, CheckResult, OfferSummary, ProductSummary } from '../../types.js' */

import { DOCS, SEO } from './common.js';

/** The date Google's product pages and schema.org's price page were read for these rules. */
export const PRODUCT_VERIFIED = '2026-12-04';
const BASE = { ...SEO, last_verified: PRODUCT_VERIFIED, scope: /** @type {const} */ ('page'), requires: ['product_pages'], confidence: /** @type {const} */ ('confirmed') };
const SELECTOR = 'script[type="application/ld+json"]';
const MICRODATA_SELECTOR = '[itemtype="https://schema.org/Product"]';
const RDFA_SELECTOR = '[typeof="Product"]';
/** ISO 4217 codes are three letters. */
const CURRENCY = /^[A-Za-z]{3}$/;

/**
 * @typedef {{unit: false} | {unit: true, problem: CheckResult['evidence']|null}} Verdict
 */

/**
 * Every Product of every html page with its selector (its place among the page's products) and its line: the JSON-LD
 * products with their block's line, then the microdata products and then the RDFa products with their element's line,
 * each counted apart. Records made before microdata or RDFa was read have none.
 * @param {CheckContext} ctx
 * @returns {Generator<{url: string, product: ProductSummary, selector: string, line: number|null}>}
 */
function* eachProduct(ctx) {
  for (const page of ctx.htmlPages) {
    let index = 0;
    for (const block of page.jsonld) {
      if (!block.valid) continue;
      for (const product of block.products ?? []) {
        index += 1;
        yield { url: page.url, product, selector: `${SELECTOR} product[${index}]`, line: block.line };
      }
    }
    let position = 0;
    for (const { line, ...product } of page.microdata_products ?? []) {
      position += 1;
      yield { url: page.url, product, selector: `${MICRODATA_SELECTOR} product[${position}]`, line };
    }
    let rdfa = 0;
    for (const { line, ...product } of page.rdfa_products ?? []) {
      rdfa += 1;
      yield { url: page.url, product, selector: `${RDFA_SELECTOR} product[${rdfa}]`, line };
    }
  }
}

/**
 * @param {string} url
 * @param {string} selector
 * @param {number|null} line
 * @param {CheckResult['evidence']|null} problem
 * @returns {CheckResult}
 */
function result(url, selector, line, problem) {
  return problem === null ? { status: 'pass', url, selector, line } : { status: 'fail', url, selector, line, evidence: problem };
}

/**
 * One result per Product, from `test`.
 * @param {CheckContext} ctx
 * @param {(product: ProductSummary) => Verdict} test
 * @returns {CheckResult[]}
 */
function byProduct(ctx, test) {
  /** @type {CheckResult[]} */
  const results = [];
  for (const { url, product, selector, line } of eachProduct(ctx)) {
    const verdict = test(product);
    if (verdict.unit) results.push(result(url, selector, line, verdict.problem));
  }
  return results;
}

/**
 * One result per offer and aggregate offer, from `test`.
 * @param {CheckContext} ctx
 * @param {(offer: OfferSummary) => Verdict} test
 * @returns {CheckResult[]}
 */
function byOffer(ctx, test) {
  /** @type {CheckResult[]} */
  const results = [];
  for (const { url, product, selector, line } of eachProduct(ctx)) {
    product.offers.forEach((offer, index) => {
      const verdict = test(offer);
      if (verdict.unit) results.push(result(url, `${selector} offer[${index + 1}]`, line, verdict.problem));
    });
  }
  return results;
}

/** @type {CheckDef} */
const requiredMissing = {
  ...BASE,
  id: 'seo.product.required_missing',
  title: 'Product markup lacks its name, or an offer, review or rating',
  description: 'Checks each Product in the JSON-LD, microdata or RDFa of html pages (and each variant of a ProductGroup) for the properties Google requires for product snippets: `name`, and one of `offers`, `review` and `aggregateRating`. Without them the product is not eligible for a product rich result.',
  severity: 'medium',
  weight: 2,
  impact: 2,
  effort: 1,
  doc_ref: DOCS.PRODUCT_SNIPPET,
  recommendation: 'Give each Product its `name` and an `offers` object with the price and currency shown on the page (or a `review` or `aggregateRating` that readers can see). Most shop platforms add these in the product template.',
  run(ctx) {
    return byProduct(ctx, (product) => {
      const missing = [
        ...(product.name ? [] : ['name']),
        ...(product.offers.length > 0 || product.review || product.rating !== null ? [] : ['offers, review or aggregateRating']),
      ];
      return {
        unit: true,
        problem: missing.length === 0 ? null : {
          observed: { missing, variant: product.variant },
          expected: 'A name, and one of offers, review and aggregateRating',
          detail: 'Google: "Product snippets require either review or aggregateRating or offers".',
        },
      };
    });
  },
};

/** @type {CheckDef} */
const priceMissing = {
  ...BASE,
  id: 'seo.product.price_missing',
  title: 'Product offer gives no price',
  description: 'Checks each offer of a Product in the JSON-LD, microdata or RDFa of html pages for its price: `price` or `priceSpecification.price` on an Offer, `lowPrice` on an AggregateOffer. Google requires it for product snippets and merchant listings.',
  severity: 'medium',
  weight: 2,
  impact: 2,
  effort: 1,
  doc_ref: DOCS.PRODUCT_SNIPPET,
  recommendation: 'Add the price shown on the page as `price` (with `priceCurrency`) to each Offer, or `lowPrice` to an AggregateOffer.',
  run(ctx) {
    return byOffer(ctx, (offer) => ({
      unit: true,
      problem: offer.price !== null ? null : {
        observed: { kind: offer.kind },
        expected: offer.kind === 'AggregateOffer' ? 'A lowPrice' : 'A price or priceSpecification.price',
      },
    }));
  },
};

/** @type {CheckDef} */
const priceFormat = {
  ...BASE,
  id: 'seo.product.price_format',
  title: 'Product price is not written as a plain number',
  description: 'Checks the price of each offer of a Product in the JSON-LD, microdata or RDFa of html pages. schema.org asks for a full stop as the decimal point, no separators and the currency in `priceCurrency` instead of a symbol in the value, so a price such as "£14", "14,99" or "1,299.00" may be misread or ignored.',
  severity: 'low',
  weight: 1,
  impact: 1,
  effort: 1,
  doc_ref: DOCS.SCHEMA_PRICE,
  recommendation: 'Write the price as a number with a full stop for the decimal point and nothing else, such as 1299.00, and give the currency as a three-letter code in `priceCurrency`.',
  run(ctx) {
    return byOffer(ctx, (offer) => (offer.price === null ? { unit: false } : {
      unit: true,
      problem: offer.price_number ? null : {
        observed: { kind: offer.kind, price: offer.price },
        expected: 'Digits, with a full stop and digits for a fraction, such as 14.99',
        detail: 'schema.org: "Use \'.\' (Unicode \'FULL STOP\' (U+002E)) rather than \',\' to indicate a decimal point. Avoid using these symbols as a readability separator."',
      },
    }));
  },
};

/** @type {CheckDef} */
const currencyMissing = {
  ...BASE,
  id: 'seo.product.currency_missing',
  title: 'Product offer gives no currency code',
  description: 'Checks each offer of a Product in the JSON-LD, microdata or RDFa of html pages that gives a price for its currency, a three-letter ISO 4217 code in `priceCurrency` next to the price. Google recommends it for product snippets and requires it for merchant listings and AggregateOffer.',
  severity: 'low',
  weight: 1,
  impact: 1,
  effort: 1,
  doc_ref: DOCS.MERCHANT_LISTING,
  recommendation: 'Add `priceCurrency` with the three-letter code of the currency shown on the page, such as GBP, EUR or TRY, next to the price.',
  run(ctx) {
    return byOffer(ctx, (offer) => (offer.price === null ? { unit: false } : {
      unit: true,
      problem: offer.currency !== null && CURRENCY.test(offer.currency) ? null : {
        observed: { kind: offer.kind, currency: offer.currency },
        expected: 'A three-letter ISO 4217 code',
        detail: 'Google: priceCurrency is "currently recommended for product snippets to help Google determine the currency more accurately, but required for merchant listing experiences."',
      },
    }));
  },
};

/** @type {CheckDef} */
const ratingIncomplete = {
  ...BASE,
  id: 'seo.product.rating_incomplete',
  title: 'Product rating lacks its value or count',
  description: 'Checks the aggregateRating of each Product in the JSON-LD, microdata or RDFa of html pages for the properties Google requires: `ratingValue`, and `ratingCount` or `reviewCount`.',
  severity: 'low',
  weight: 1,
  impact: 1,
  effort: 1,
  doc_ref: DOCS.REVIEW_SNIPPET,
  recommendation: 'Give the rating its average in `ratingValue` and the number of ratings or reviews in `ratingCount` or `reviewCount`, as shown on the page; remove the rating if the page shows none.',
  run(ctx) {
    return byProduct(ctx, (product) => {
      if (product.rating === null) return { unit: false };
      const missing = [...(product.rating.rating_value ? [] : ['ratingValue']), ...(product.rating.count ? [] : ['ratingCount or reviewCount'])];
      return {
        unit: true,
        problem: missing.length === 0 ? null : {
          observed: { missing },
          expected: 'A ratingValue, and a ratingCount or reviewCount',
          detail: 'Google: "At least one of ratingCount or reviewCount is required."',
        },
      };
    });
  },
};

/** @type {CheckDef} */
const merchantFieldsMissing = {
  ...BASE,
  id: 'seo.product.merchant_fields_missing',
  title: 'Product markup lacks what merchant listings use',
  description: 'Checks each Product with an Offer in the JSON-LD, microdata or RDFa of html pages for what Google\'s merchant listing page requires or recommends beyond the product snippet: an image, a price above zero, availability, a description, a brand name and an identifier (sku, mpn, gtin or isbn). Only pages where a shopper can buy the product are eligible for merchant listings, which the markup does not say, so this is information.',
  severity: 'info',
  weight: 0,
  impact: 1,
  effort: 1,
  doc_ref: DOCS.MERCHANT_LISTING,
  recommendation: 'If shoppers can buy the product on this page, add the missing properties named in the evidence from the product\'s data: `image`, `description`, `brand` with its `name`, `sku` or `gtin`, and each offer\'s `availability`, matching what the page shows.',
  run(ctx) {
    return byProduct(ctx, (product) => {
      const offers = product.offers.filter((offer) => offer.kind === 'Offer');
      if (offers.length === 0) return { unit: false };
      const missing = [
        ...(product.image ? [] : ['image']),
        ...(offers.some((offer) => offer.price_value !== null && offer.price_value <= 0) ? ['price above zero'] : []),
        ...(offers.every((offer) => offer.availability) ? [] : ['availability']),
        ...(product.description ? [] : ['description']),
        ...(product.brand ? [] : ['brand.name']),
        ...(product.identifier ? [] : ['sku, mpn, gtin or isbn']),
      ];
      return {
        unit: true,
        problem: missing.length === 0 ? null : {
          observed: { missing, variant: product.variant },
          expected: 'An image, a price above zero, availability, a description, a brand name and an identifier',
          detail: 'Google: "Only pages where a shopper can purchase a product are eligible for merchant listing experiences".',
        },
      };
    });
  },
};

export const productChecks = [requiredMissing, priceMissing, priceFormat, currencyMissing, ratingIncomplete, merchantFieldsMissing];
