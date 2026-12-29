// JSON-LD blocks: validity and the schema.org types they declare. Pure.

/** @import { ArticleSummary, JsonLdBlock, LocalBusinessFields, OfferSummary, ProductSummary, ProfileEntity, VideoObjectSummary } from '../types.js' */

import { LIMITS } from '../config.js';
import { clip } from '../util/strings.js';
import { normalizeUrl } from '../util/url.js';
import { isLocalBusinessType } from '../util/local-business.js';
import { describedIn, filled, idOf, identified, isObject, objectsIn, topNodes } from './jsonld-nodes.js';

const MAX_TYPES = 50;
/** `VideoObject`s recorded per block, and how far and how wide the search for them goes. */
const MAX_VIDEOS = 20;
const MAX_PROFILES = 20;
const MAX_ARTICLES = 20;
const MAX_PRODUCTS = 20;
const MAX_OFFERS = 20;
/** schema.org's `Product`, also as `schema:Product` or a full URL; `ProductGroup` is not one. */
const PRODUCT_TYPE = /(?:^|[:/])Product$/;
const PRODUCT_GROUP_TYPE = /(?:^|[:/])ProductGroup$/;
const AGGREGATE_OFFER_TYPE = /(?:^|[:/])AggregateOffer$/;
/** A price as schema.org asks it to be written: digits, and a full stop with digits after it for a fraction. */
const PLAIN_PRICE = /^\d+(?:\.\d+)?$/;
/** The product identifiers Google's merchant listing page names. */
const IDENTIFIERS = ['sku', 'mpn', 'gtin', 'gtin8', 'gtin12', 'gtin13', 'gtin14', 'isbn'];
/** The schema.org types Google's Article structured data is based on, also as `schema:BlogPosting` or a full URL. */
const ARTICLE_TYPE = /(?:^|[:/])(?:Article|NewsArticle|BlogPosting)$/;
/**
 * schema.org types that describe who is behind a site, whose `sameAs` names its profiles elsewhere: `Organization` and
 * its kinds (any type whose name ends in "Organization"), `LocalBusiness` and `OnlineBusiness` and theirs (ending in
 * "Business"), a few kinds with other names, and `Person`.
 */
const PROFILE_TYPE = /(?:^|[:/])(?:[A-Za-z]*Organization|[A-Za-z]*Business|Corporation|NGO|OnlineStore|Store|Restaurant|Airline|Consortium|Person)$/;

/**
 * @param {unknown} value
 * @param {string[]} types
 */
function addTypes(value, types) {
  const values = Array.isArray(value) ? value : [value];
  for (const type of values) {
    if (typeof type !== 'string' || type.trim() === '' || types.length >= MAX_TYPES) continue;
    const clipped = clip(type.trim(), LIMITS.maxStringLength);
    if (!types.includes(clipped)) types.push(clipped);
  }
}

/**
 * True when a `@type` value names schema.org's `VideoObject`, also as `schema:VideoObject` or a full URL.
 * @param {unknown} type
 */
function isVideoType(type) {
  const values = Array.isArray(type) ? type : [type];
  return values.some((value) => typeof value === 'string' && /(?:^|[:/])VideoObject$/.test(value.trim()));
}

/**
 * Whether a `thumbnailUrl` value gives a thumbnail: a non-empty string, an
 * array with one, or an object with a `url` or `contentUrl`.
 * @param {unknown} value
 */
function hasThumbnail(value) {
  const values = Array.isArray(value) ? value : [value];
  return values.some((item) => filled(item) || (isObject(item) && (filled(item.url) || filled(item.contentUrl))));
}

/**
 * Every `VideoObject` anywhere in parsed JSON-LD, in document order, with
 * which of Google's required properties it has. The search is iterative and
 * stops at `MAX_DEPTH` levels and `MAX_NODES` values.
 * @param {unknown} data
 * @returns {VideoObjectSummary[]}
 */
function videoObjects(data) {
  /** @type {VideoObjectSummary[]} */
  const videos = [];
  for (const value of objectsIn(data)) {
    if (videos.length >= MAX_VIDEOS) break;
    if (isVideoType(value['@type'])) {
      videos.push({ name: filled(value.name), thumbnail_url: hasThumbnail(value.thumbnailUrl), upload_date: filled(value.uploadDate) });
    }
  }
  return videos;
}

/**
 * The first non-empty string of a value that is a string or an array of them, trimmed and clipped, or null.
 * @param {unknown} value
 * @returns {string|null}
 */
function firstText(value) {
  const found = (Array.isArray(value) ? value : [value]).find(filled);
  return typeof found === 'string' ? clip(found.trim(), LIMITS.maxStringLength) : null;
}

/**
 * The address of the first image a `logo` value gives: a URL, an ImageObject with a `url` or `contentUrl`, or an array
 * of either. Null when it gives none.
 * @param {unknown} value
 * @returns {string|null}
 */
function firstImage(value) {
  for (const item of Array.isArray(value) ? value : [value]) {
    if (filled(item)) return firstText(item);
    if (isObject(item)) {
      const url = firstText(item.url) ?? firstText(item.contentUrl);
      if (url !== null) return url;
    }
  }
  return null;
}

/** The parts of a PostalAddress, in the order the record lists the ones given. */
const ADDRESS_PARTS = ['streetAddress', 'addressLocality', 'addressRegion', 'postalCode', 'addressCountry'];

/**
 * The digits after the decimal point of each number written for `key` in the block's text, by the value it parses to:
 * JSON.parse turns 41.10000 into 41.1, and Google counts the decimal places as written.
 * @param {string} text
 * @param {string} key
 * @returns {Map<number, number>}
 */
function writtenDecimals(text, key) {
  /** @type {Map<number, number>} */
  const found = new Map();
  const pattern = new RegExp(`"${key}"\\s*:\\s*"?(-?\\d{1,3}(?:\\.(\\d{1,20}))?)"?`, 'g');
  let count = 0;
  for (const match of text.matchAll(pattern)) {
    if ((count += 1) > MAX_PROFILES * 4) break;
    const value = Number(match[1]);
    const places = match[2]?.length ?? 0;
    if (!found.has(value) || /** @type {number} */ (found.get(value)) < places) found.set(value, places);
  }
  return found;
}

/**
 * A coordinate and how many decimal places it is written with, or null when the value is not a number or a numeric string.
 * @param {unknown} value
 * @param {Map<number, number>} [written]
 * @returns {{value: number, places: number}|null}
 */
function coordinate(value, written = new Map()) {
  if (typeof value === 'string' && /^\s*-?\d{1,3}(?:\.\d+)?\s*$/.test(value)) {
    return { value: Number(value), places: value.trim().split('.')[1]?.length ?? 0 };
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const shortest = String(value).split('.')[1]?.length ?? 0;
  return { value, places: Math.max(shortest, written.get(value) ?? 0) };
}

/**
 * The parts a PostalAddress gives, each with its text. A part may be an object with a name, such as a Country.
 * @param {Record<string, unknown>} address
 * @returns {{part: string, text: string}[]}
 */
function addressParts(address) {
  return ADDRESS_PARTS.flatMap((part) => {
    const value = address[part];
    const text = firstText(value) ?? (isObject(value) ? firstText(value.name) : null);
    return text === null ? [] : [{ part, text }];
  });
}

/**
 * What Google's local business rules read of a LocalBusiness (rule set 0.2.3).
 * @param {Record<string, unknown>} value
 * @param {string} text  The block's JSON text, for the decimal places of the coordinates.
 * @param {(address: unknown) => unknown} addressOf  The object that describes an address of the block.
 * @param {(geo: unknown) => unknown} geoOf  The same for its coordinates.
 * @returns {LocalBusinessFields}
 */
function localFields(value, text, addressOf, geoOf) {
  const address = addressOf(Array.isArray(value.address) ? value.address.find((item) => filled(item) || isObject(item)) : value.address);
  const parts = isObject(address) ? addressParts(address) : [];
  const geo = geoOf(Array.isArray(value.geo) ? value.geo.find(isObject) : value.geo);
  const hours = value.openingHoursSpecification;
  const price = (Array.isArray(value.priceRange) ? value.priceRange : [value.priceRange]).find(filled);
  return {
    address: filled(address) ? 'text' : parts.length > 0 ? 'parts' : null,
    address_parts: parts.map(({ part }) => part),
    address_text: filled(address) ? clip(String(address).replace(/\s+/g, ' ').trim(), LIMITS.maxStringLength)
      : parts.length > 0 ? clip(parts.map((given) => given.text).join(', '), LIMITS.maxStringLength) : null,
    telephone: firstText(value.telephone),
    geo: isObject(geo) ? {
      latitude: coordinate(geo.latitude, writtenDecimals(text, 'latitude')),
      longitude: coordinate(geo.longitude, writtenDecimals(text, 'longitude')),
    } : null,
    hours_specification: isObject(hours) || (Array.isArray(hours) && hours.some(isObject)),
    hours_text: (Array.isArray(value.openingHours) ? value.openingHours : [value.openingHours]).some(filled),
    price_range_length: typeof price === 'string' ? price.trim().length : null,
  };
}

/**
 * Every Organization, business or Person at the top level of parsed JSON-LD
 * (the object, each object of a top-level array, and the objects in their
 * `@graph`), in document order, with how many non-empty `sameAs` URLs it gives
 * (a string or an array of them), and its `@id`, `name`, `url` and `logo` (since rule set 0.2.2). An author or publisher nested inside another
 * object describes someone else, so it is not read. At most `MAX_PROFILES`.
 * The address and the coordinates of a LocalBusiness may be given by reference (`describedIn`, since rule set 0.3.9).
 * @param {unknown} data
 * @param {string} text  The block's JSON text.
 * @returns {ProfileEntity[]}
 */
function profileEntities(data, text) {
  /** @type {ProfileEntity[]} */
  const profiles = [];
  const addressOf = describedIn(data, (object) => addressParts(object).length > 0);
  const geoOf = describedIn(data, (object) => coordinate(object.latitude) !== null && coordinate(object.longitude) !== null);
  for (const value of topNodes(data)) {
    if (profiles.length >= MAX_PROFILES) break;
    const types = (Array.isArray(value['@type']) ? value['@type'] : [value['@type']]).filter((item) => typeof item === 'string');
    const local = types.find((item) => isLocalBusinessType(item));
    const type = local ?? types.find((item) => PROFILE_TYPE.test(item.trim()));
    if (typeof type !== 'string') continue;
    const sameAs = Array.isArray(value.sameAs) ? value.sameAs : [value.sameAs];
    profiles.push({
      type: clip(type.trim(), LIMITS.maxStringLength),
      same_as: sameAs.filter(filled).length,
      id: firstText(value['@id']),
      name: firstText(value.name),
      url: firstText(value.url),
      logo: firstImage(value.logo),
      local: local === undefined ? null : localFields(value, text, addressOf, geoOf),
    });
  }
  return profiles;
}

/** @param {Record<string, unknown>} object @returns {string} Its name, trimmed; empty when it has none that is text. */
const nameOf = (object) => (typeof object.name === 'string' ? object.name.trim() : '');

/** @param {Record<string, unknown>} object @returns {boolean} Whether it has a `url` or `sameAs` of its own. */
const hasLink = (object) => filled(object.url) || firstText(object.sameAs) !== null;

/**
 * Whether an author of a block has a link: its own, or that of an object with its `@id` and its name, or without a name.
 * One `@id` with two names is a mistake of the page, and the link of the other name leads to someone else.
 * @param {unknown} data
 * @returns {(author: Record<string, unknown>) => boolean}
 */
function linkedIn(data) {
  /** @type {Set<string>|undefined} */
  let linked;
  /** An `@id` and a name as one text. @param {Record<string, unknown>} object @param {string} name */
  const key = (object, name) => JSON.stringify([idOf(object), name]);
  return (author) => {
    if (hasLink(author) || idOf(author) === '') return hasLink(author);
    linked ??= new Set(identified(data).filter(hasLink).map((object) => key(object, nameOf(object))));
    return linked.has(key(author, nameOf(author))) || linked.has(key(author, ''));
  };
}

/**
 * Every Article, NewsArticle or BlogPosting at the top level of a block or in its `@graph`, with what Google's Article
 * page and its authorship advice read (rule set 0.2.4): how many authors it names, how many of them have a name and
 * a `url` or `sameAs`, and whether it gives `datePublished` and `dateModified`. An author given as text counts as named
 * and not linked. An author object without a name whose `@id` names an object of the same block (a node reference, such
 * as `{"@id": "https://example.com/#person"}` to a Person in the `@graph`) is read as that object (since rule set 0.2.6;
 * `describedIn`), and one with a name may have its link there (since rule set 0.3.9; `linkedIn`). At most `MAX_ARTICLES`.
 * @param {unknown} data
 * @returns {ArticleSummary[]}
 */
function articles(data) {
  /** @type {ArticleSummary[]} */
  const out = [];
  const personOf = describedIn(data, (object) => nameOf(object) !== '');
  const isLinked = linkedIn(data);
  for (const value of topNodes(data)) {
    if (out.length >= MAX_ARTICLES) break;
    const types = (Array.isArray(value['@type']) ? value['@type'] : [value['@type']]).filter((item) => typeof item === 'string');
    const type = types.find((item) => ARTICLE_TYPE.test(item.trim()));
    if (typeof type !== 'string') continue;
    const authors = (Array.isArray(value.author) ? value.author : [value.author]).filter((item) => filled(item) || isObject(item)).map(personOf);
    // Thousands of references can lead to one object, so each is judged once.
    const people = [...new Set(authors)];
    const named = new Set(people.filter((item) => filled(item) || (isObject(item) && filled(item.name))));
    const linked = new Set(people.filter((item) => isObject(item) && isLinked(item)));
    out.push({
      type: clip(type.trim(), LIMITS.maxStringLength),
      authors: authors.length,
      named_authors: authors.filter((item) => named.has(item)).length,
      linked_authors: authors.filter((item) => linked.has(item)).length,
      date_published: filled(value.datePublished),
      date_modified: filled(value.dateModified),
    });
  }
  return out;
}

/**
 * True when a `@type` value is or includes a type that `pattern` matches.
 * @param {unknown} type
 * @param {RegExp} pattern
 */
function hasType(type, pattern) {
  return (Array.isArray(type) ? type : [type]).some((value) => typeof value === 'string' && pattern.test(value.trim()));
}

/** @param {unknown} value @returns {boolean} A non-empty string, or a finite number. */
const given = (value) => filled(value) || (typeof value === 'number' && Number.isFinite(value));

/**
 * The objects a property gives: the object, or the objects of an array. An object that holds only an `@id` naming an
 * object of the block is read as that object.
 * @param {unknown} value
 * @param {Map<string, Record<string, unknown>>} byId
 * @returns {Record<string, unknown>[]}
 */
function objectsOf(value, byId) {
  return (Array.isArray(value) ? value : [value]).filter(isObject).map((item) => {
    const keys = Object.keys(item).filter((key) => key !== '@type');
    if (keys.length !== 1 || keys[0] !== '@id' || typeof item['@id'] !== 'string') return item;
    return byId.get(item['@id'].trim()) ?? item;
  });
}

/**
 * A price as written, whether it is a plain number, and its value.
 * @param {unknown} value
 * @returns {{price: string|null, price_number: boolean, price_value: number|null}}
 */
function priceOf(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return { price: String(value), price_number: value >= 0, price_value: value };
  if (!filled(value)) return { price: null, price_number: false, price_value: null };
  const text = String(value).trim();
  const plain = PLAIN_PRICE.test(text);
  return { price: clip(text, LIMITS.maxStringLength), price_number: plain, price_value: plain ? Number(text) : null };
}

/**
 * What Google's product rules read of one object of `offers` (rule set 0.2.8).
 * @param {Record<string, unknown>} offer
 * @param {Map<string, Record<string, unknown>>} byId
 * @returns {OfferSummary}
 */
function offerSummary(offer, byId) {
  const availability = given(offer.availability) || (Array.isArray(offer.availability) && offer.availability.some(given));
  if (hasType(offer['@type'], AGGREGATE_OFFER_TYPE)) {
    return { kind: 'AggregateOffer', ...priceOf(offer.lowPrice), currency: firstText(offer.priceCurrency), availability };
  }
  if (given(offer.price)) return { kind: 'Offer', ...priceOf(offer.price), currency: firstText(offer.priceCurrency), availability };
  const spec = objectsOf(offer.priceSpecification, byId).find((item) => given(item.price));
  if (spec !== undefined) return { kind: 'Offer', ...priceOf(spec.price), currency: firstText(spec.priceCurrency), availability };
  return { kind: 'Offer', price: null, price_number: false, price_value: null, currency: firstText(offer.priceCurrency), availability };
}

/**
 * What Google's product snippet and merchant listing rules read of a Product (rule set 0.2.8). A variant (in the
 * `hasVariant` of a ProductGroup, or naming one in `isVariantOf`) without its own `aggregateRating`, `review`, `brand` or
 * `description` takes its group's, as Google's variants page describes them.
 * @param {Record<string, unknown>} value
 * @param {Map<string, Record<string, unknown>>} byId
 * @param {Record<string, unknown>|null} group  The ProductGroup of a variant.
 * @returns {ProductSummary}
 */
function productSummary(value, byId, group) {
  /** @param {string} key */
  const shared = (key) => (value[key] === undefined || value[key] === null) && group !== null ? group[key] : value[key];
  const brand = shared('brand');
  const description = shared('description');
  const rating = objectsOf(shared('aggregateRating'), byId)[0];
  return {
    variant: group !== null,
    name: filled(value.name),
    image: firstImage(value.image) !== null,
    description: filled(description) || (isObject(description) && filled(description.text)),
    brand: (Array.isArray(brand) ? brand : [brand]).some(filled) || objectsOf(brand, byId).some((item) => filled(item.name)),
    identifier: IDENTIFIERS.some((key) => given(value[key])),
    review: objectsOf(shared('review'), byId).length > 0,
    rating: rating === undefined ? null : {
      rating_value: given(rating.ratingValue),
      count: given(rating.ratingCount) || given(rating.reviewCount),
    },
    offers: objectsOf(value.offers, byId).slice(0, MAX_OFFERS).map((offer) => offerSummary(offer, byId)),
  };
}

/**
 * True when a variant gives nothing but a link to another page: Google's multi-page examples list "a variant with only
 * the url property to link to the variants on the other page". Such a variant is described on its own page, not this
 * one. A variant whose `url` is this page, or that gives no `url`, is not a link, and neither is any variant when the
 * page's URL is not known.
 * @param {Record<string, unknown>} value
 * @param {ProductContext} context
 * @param {string|null} page  `context.pageUrl`, normalized.
 */
function onlyLink(value, context, page) {
  const url = firstText(value.url);
  if (url === null || context.pageUrl === undefined) return false;
  if (!Object.keys(value).every((key) => ['@context', '@type', '@id', 'url', 'isVariantOf'].includes(key))) return false;
  const target = normalizeUrl(url, context.baseUrl ?? context.pageUrl);
  return target !== null && target !== page;
}

/**
 * What the product reader knows of the page: its URL, and the URL relative links resolve against (its `<base href>`).
 * @typedef {{pageUrl?: string, baseUrl?: string}} ProductContext
 */

/**
 * The ProductGroup a Product names in its `isVariantOf`: an inline ProductGroup, or a reference by `@id` to one of the
 * same block. Null when it names none.
 * @param {Record<string, unknown>} value
 * @param {Map<string, Record<string, unknown>>} byId
 * @returns {Record<string, unknown>|null}
 */
function variantOf(value, byId) {
  return objectsOf(value.isVariantOf, byId).find((item) => hasType(item['@type'], PRODUCT_GROUP_TYPE)) ?? null;
}

/**
 * The name and `url` a Product gives, to tell the same product in JSON-LD and in microdata (extract/html.js).
 * @param {Record<string, unknown>} value
 * @returns {{name: string|null, url: string|null}}
 */
export function productIdentity(value) {
  return { name: firstText(value.name), url: firstText(value.url) };
}

/**
 * Every Product at the top level of `data`, in its `@graph` or as the `mainEntity` of an object there, and every
 * variant in the `hasVariant` of a ProductGroup in those places, in document order (rule set 0.2.8), each with the object
 * it was read from. A Product there that names its group in `isVariantOf` is a variant of that group too, read once
 * when the group also lists it in `hasVariant`. A Product nested elsewhere (in an ItemList, an `isRelatedTo`, an
 * `itemOffered`) is not read, nor a variant that gives only its `url` and that url is another page (`onlyLink`). A
 * variant's unit names its group. At most `MAX_PRODUCTS`.
 * @param {unknown} data  Parsed JSON-LD, or a page's microdata items in the same shape (extract/microdata.js).
 * @param {ProductContext} [context]
 * @returns {{node: Record<string, unknown>, group: Record<string, unknown>|null, summary: ProductSummary}[]}
 */
export function productUnits(data, context = {}) {
  /** @type {{node: Record<string, unknown>, group: Record<string, unknown>|null, summary: ProductSummary}[]} */
  const out = [];
  const page = context.pageUrl === undefined ? null : normalizeUrl(context.pageUrl);
  const tops = topNodes(data);
  const topSet = new Set(tops);
  /** @type {Map<string, Record<string, unknown>>} */
  const byId = new Map();
  for (const node of tops) {
    const id = typeof node['@id'] === 'string' ? node['@id'].trim() : '';
    if (id !== '' && !byId.has(id)) byId.set(id, node);
  }
  /** @type {Record<string, unknown>[]} */
  const candidates = [];
  for (const node of tops) {
    candidates.push(node);
    for (const main of objectsOf(node.mainEntity, byId)) if (!topSet.has(main)) candidates.push(main);
  }
  /** @type {Map<Record<string, unknown>, Record<string, unknown>>} each variant and its group */
  const groupOf = new Map();
  for (const node of candidates) {
    if (!hasType(node['@type'], PRODUCT_GROUP_TYPE)) continue;
    for (const variant of objectsOf(node.hasVariant, byId)) {
      if (hasType(variant['@type'], PRODUCT_TYPE) && !groupOf.has(variant)) groupOf.set(variant, node);
    }
  }
  /** @type {Set<Record<string, unknown>>} */
  const seen = new Set();
  /** @param {Record<string, unknown>} node @param {Record<string, unknown>|null} group */
  const add = (node, group) => {
    if ((group === null && node.isVariantOf === undefined) || !onlyLink(node, context, page)) out.push({ node, group, summary: productSummary(node, byId, group) });
  };
  for (const node of candidates) {
    // A variant given at the top level and referred to from its group's hasVariant is read with its group.
    if (out.length >= MAX_PRODUCTS || seen.has(node) || groupOf.has(node)) continue;
    seen.add(node);
    if (hasType(node['@type'], PRODUCT_TYPE)) add(node, variantOf(node, byId));
    else if (hasType(node['@type'], PRODUCT_GROUP_TYPE)) {
      for (const variant of objectsOf(node.hasVariant, byId)) {
        if (out.length >= MAX_PRODUCTS || seen.has(variant) || groupOf.get(variant) !== node) continue;
        seen.add(variant);
        add(variant, node);
      }
    }
  }
  return out;
}

/**
 * Parse the text of one `<script type="application/ld+json">`.
 * `types` holds `@type` values of the top-level object (or of each object in a
 * top-level array) and of the objects in their `@graph`, in order, once each.
 * `videos` holds every `VideoObject` in the block, at any depth, and
 * `profiles` every Organization, business or Person at the top level and in `@graph`, with its `sameAs` count, and
 * `articles` every Article, NewsArticle or BlogPosting there, and `products` every Product there or in their `mainEntity`
 * and every variant of a ProductGroup there (in its `hasVariant` or naming it in `isVariantOf`).
 * Empty content is not valid JSON and is reported as such. `options.pageUrl` and `options.baseUrl` tell a variant that
 * links to another page (`productUnits`). With `options.identities`, the name and `url` of each product read, and of
 * the group of each variant read, are added to it (extract/html.js).
 * @param {string} text
 * @param {number|null} line
 * @param {ProductContext & {identities?: {name: string|null, url: string|null}[]}} [options]
 * @returns {JsonLdBlock}
 */
export function parseJsonLd(text, line, options = {}) {
  /** @type {unknown} */
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    const message = text.trim() === '' ? 'Empty JSON-LD script' : /** @type {Error} */ (error).message;
    return { valid: false, types: [], error: clip(message, LIMITS.maxStringLength), line, videos: [], profiles: [], articles: [], products: [] };
  }
  /** @type {string[]} */
  const types = [];
  for (const item of Array.isArray(data) ? data : [data]) {
    if (!isObject(item)) continue;
    addTypes(item['@type'], types);
    const graph = item['@graph'];
    for (const node of Array.isArray(graph) ? graph : [graph]) {
      if (isObject(node)) addTypes(node['@type'], types);
    }
  }
  const units = productUnits(data, { pageUrl: options.pageUrl, baseUrl: options.baseUrl });
  const { identities } = options;
  if (identities !== undefined) {
    const groups = new Set();
    for (const { node, group } of units) {
      identities.push(productIdentity(node));
      if (group !== null && !groups.has(group)) {
        groups.add(group);
        identities.push(productIdentity(group));
      }
    }
  }
  return {
    valid: true, types, error: null, line, videos: videoObjects(data), profiles: profileEntities(data, text), articles: articles(data),
    products: units.map((unit) => unit.summary),
  };
}
