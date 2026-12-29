// Objects of one JSON-LD block that name one another by their @id: which of them is read for an author, an address and
// coordinates. Everything else is read as written.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseJsonLd } from '../../plugin/server/src/extract/jsonld.js';
import { assertWithin, cpuNow } from '../helpers/timing.js';

const ADA = { '@type': 'Person', '@id': '#a', name: 'Ada', url: 'https://s.test/ada' };

/**
 * How many authors the Article of a block has, how many of them have a name, and how many a link.
 * @param {unknown} author
 * @param {unknown[]} others  The other objects of the @graph.
 */
function authorsOf(author, others) {
  const [article] = parseJsonLd(JSON.stringify({ '@graph': [{ '@type': 'Article', author }, ...others] }), 1).articles ?? [];
  return [article.authors, article.named_authors, article.linked_authors];
}

test('an author without a name of its own is read from the first object with its @id that has one', () => {
  /** @type {[string, unknown, unknown[], number[]][]} */
  const rows = [
    ['a bare reference', { '@id': ' #a ' }, [ADA], [1, 1, 1]],
    ['an empty sameAs beside it', { '@id': '#a', sameAs: [] }, [ADA], [1, 1, 1]],
    ['a blank name', { '@id': '#a', name: ' ' }, [ADA], [1, 1, 1]],
    ['a name that is an object', { '@id': '#a', name: { '@value': 'Ada', '@language': 'tr' } }, [ADA], [1, 1, 1]],
    ['a url that is an object', { '@id': '#a', url: { '@id': 'https://s.test/ada' } }, [ADA], [1, 1, 1]],
    ['a link of its own', { '@id': '#a', url: 'https://s.test/ada' }, [{ '@id': '#a', name: 'Ada' }], [1, 1, 1]],
    ['a Person nested in another object', { '@id': '#a' }, [{ '@type': 'WebPage', reviewedBy: ADA }], [1, 1, 1]],
    ['a Person after an object without a name', { '@id': '#a' }, [{ '@id': '#a', '@type': 'Person' }, ADA], [1, 1, 1]],
    ['a Person in a circle of references', { '@id': '#a' }, [{ ...ADA, worksFor: { '@id': '#o' } }, { '@id': '#o', employee: { '@id': '#a' } }], [1, 1, 1]],
    ['two names: the first counts, and its link', { '@id': '#a' }, [{ ...ADA, url: undefined }, { ...ADA, name: 'Bo' }], [1, 1, 0]],
    ['no object with the @id', { '@id': '#nowhere' }, [ADA], [1, 0, 0]],
    ['a link but no name anywhere', ['Cem', { '@id': '#a' }], [{ '@id': '#a', url: 'https://s.test/ada' }], [2, 1, 1]],
  ];
  for (const [what, author, others, expected] of rows) assert.deepEqual(authorsOf(author, others), expected, what);
});

test('a named author without a link takes the one of an object with its @id and its name, or without a name', () => {
  /** @type {[string, unknown, unknown[], number[]][]} */
  const rows = [
    ['the same name', { '@id': '#a', name: 'Ada' }, [ADA], [1, 1, 1]],
    ['the same name but for spaces, and an empty sameAs', { '@id': '#a', name: ' Ada', sameAs: [] }, [ADA], [1, 1, 1]],
    ['an object without a name', { '@id': '#a', name: 'Ada' }, [{ '@id': '#a', sameAs: ['https://social.test/ada'] }], [1, 1, 1]],
    ['the same Person before without a link', { '@id': '#a' }, [{ '@type': 'WebPage', reviewedBy: { '@id': '#a', name: 'Ada', url: [] } }, ADA], [1, 1, 1]],
    ['another name under the @id', { '@id': '#a', name: 'Bo' }, [ADA], [1, 1, 0]],
    ['the same name without an @id', { name: 'Ada' }, [{ ...ADA, '@id': undefined }], [1, 1, 0]],
    ['one of three', [{ '@id': '#a', name: 'Ada' }, { '@id': '#b', name: 'Bo' }, 'Cem'], [ADA, { '@id': '#b', name: 'Bo' }], [3, 3, 1]],
  ];
  for (const [what, author, others, expected] of rows) assert.deepEqual(authorsOf(author, others), expected, what);
});

test('a Person after thousands of other values is still found, and thousands of references to one @id are read quickly', () => {
  const reviews = { '@type': 'Product', review: Array.from({ length: 11_000 }, () => ({ '@type': 'Review' })) };
  assert.deepEqual(authorsOf({ '@id': '#a' }, [reviews, ADA]), [1, 1, 1], 'the search among nested objects stops after 10,000 values, not the one at the top');
  const many = 100_000;
  const references = Array.from({ length: many }, () => ({ '@id': '#a' }));
  const namesakes = Array.from({ length: many }, (_, i) => ({ '@id': '#a', name: `Author ${i}` }));
  const heavy = { '@id': '#a', name: `${' '.repeat(1_000_000)}Ada`, sameAs: Array.from({ length: many }, () => '') };
  const started = cpuNow();
  assert.deepEqual(authorsOf(references, [...references, ADA]), [many, many, many]);
  assert.deepEqual(authorsOf(namesakes, references), [many, many, 0]);
  assert.deepEqual(authorsOf(references, [heavy]), [many, many, 0]);
  assertWithin(cpuNow() - started, 8000, `${many} references to one @id, three times`);
});

/** What is recorded of the first LocalBusiness of a block. @param {Record<string, unknown>} fields @param {unknown[]} others */
function localOf(fields, others) {
  const block = parseJsonLd(JSON.stringify({ '@graph': [{ '@type': 'Dentist', '@id': '#d', name: 'Smile', ...fields }, ...others] }), 1);
  const local = block.profiles?.[0].local;
  assert.ok(local);
  return local;
}

test('an address that gives no part of its own is read whole from the first object with its @id that gives one', () => {
  const adr = { '@type': 'PostalAddress', '@id': '#adr', streetAddress: 'Main 1', addressLocality: 'Bursa', postalCode: '16010' };
  /** @type {[string, unknown, unknown[], string|null][]} */
  const rows = [
    ['a bare reference', { '@id': '#adr' }, [adr], 'Main 1, Bursa, 16010'],
    ['a reference in a list', [{ '@id': '#adr' }], [adr], 'Main 1, Bursa, 16010'],
    ['a blank street of its own', { '@id': '#adr', streetAddress: '' }, [adr], 'Main 1, Bursa, 16010'],
    ['an object that gives no part before the one that does', { '@id': '#adr' }, [{ '@id': '#adr', '@type': 'PostalAddress' }, adr, { ...adr, streetAddress: 'Quay 2' }], 'Main 1, Bursa, 16010'],
    ['a country given by its name', { '@id': '#adr' }, [{ '@id': '#adr', addressCountry: { '@type': 'Country', name: 'TR' } }], 'TR'],
    ['one part of its own: nothing is mixed in', { '@id': '#adr', addressLocality: 'Izmir' }, [adr], 'Izmir'],
    ['no object with the @id', { '@id': '#nowhere' }, [adr], null],
    ['no @id', { '@type': 'PostalAddress' }, [adr], null],
  ];
  for (const [what, address, others, expected] of rows) assert.equal(localOf({ address }, others).address_text, expected, what);
  assert.deepEqual(localOf({ address: { '@id': '#adr' } }, [adr]).address_parts, ['streetAddress', 'addressLocality', 'postalCode']);
});

test('coordinates are read as a pair: from the geo itself when it gives both, else from the first object with its @id that does', () => {
  const place = { '@type': 'GeoCoordinates', '@id': '#g', latitude: 41.5, longitude: '29.25' };
  const pair = { latitude: { value: 41.5, places: 1 }, longitude: { value: 29.25, places: 2 } };
  /** @type {[string, unknown, unknown[], unknown][]} */
  const rows = [
    ['a bare reference', { '@id': '#g' }, [place], pair],
    ['one coordinate of its own', { '@id': '#g', latitude: 40.125 }, [{ '@id': '#g', longitude: 1 }, place], pair],
    ['coordinates that are no numbers', { '@id': '#g', latitude: 'north', longitude: 'east' }, [place], pair],
    ['both of its own', { '@id': '#g', latitude: 40.125, longitude: 30 }, [place], { latitude: { value: 40.125, places: 3 }, longitude: { value: 30, places: 0 } }],
    ['one coordinate and no @id', { latitude: 40.125 }, [place], { latitude: { value: 40.125, places: 3 }, longitude: null }],
    ['no object with the @id', { '@id': '#nowhere' }, [place], { latitude: null, longitude: null }],
  ];
  for (const [what, geo, others, expected] of rows) assert.deepEqual(localOf({ geo }, others).geo, expected, what);
});

test('nothing else is taken from another object with the same @id', () => {
  const twin = {
    '@id': '#d', '@type': 'Organization', name: 'Smile Ltd', url: 'https://s.test/', logo: 'https://s.test/l.png', sameAs: ['https://social.test/smile'],
    telephone: '+90 224 555 01 01', address: 'Main 1', geo: { latitude: 1, longitude: 2 }, priceRange: '$$', openingHours: 'Mo-Fr 09:00-17:00', openingHoursSpecification: { opens: '09:00' },
  };
  const [dentist] = parseJsonLd(JSON.stringify([{ '@type': 'Dentist', '@id': '#d' }, twin]), 1).profiles ?? [];
  assert.deepEqual(dentist, {
    type: 'Dentist', same_as: 0, id: '#d', name: null, url: null, logo: null,
    local: { address: null, address_parts: [], address_text: null, telephone: null, geo: null, hours_specification: false, hours_text: false, price_range_length: null },
  });
  const [article] = parseJsonLd(JSON.stringify([{ '@type': 'Article', '@id': '#p' }, { '@id': '#p', author: ADA, datePublished: '2026-12-01', dateModified: '2026-12-02' }]), 1).articles ?? [];
  assert.deepEqual([article.authors, article.date_published, article.date_modified], [0, false, false]);
});

test('tens of thousands of entries in one block cost one pass', () => {
  const cost = (/** @type {unknown} */ data, pageUrl = 'https://example.test/p') => {
    const text = JSON.stringify(data);
    const started = cpuNow();
    parseJsonLd(text, 1, { pageUrl, baseUrl: 'https://example.test/' });
    return cpuNow() - started;
  };
  // The list of all entries was searched again for each main entity: some 20 times the cost of another property.
  const other = cost(Array(100_000).fill({ author: {} }));
  assertWithin(cost(Array(100_000).fill({ mainEntity: {} })), other * 5 + 200, 'main entities');
  // The page's own address was read again for each variant that only links to another page.
  const variants = { '@type': 'ProductGroup', name: 'g', hasVariant: Array.from({ length: 20_000 }, (_, i) => ({ '@type': 'Product', url: `/${i}` })) };
  const short = cost(variants);
  assertWithin(cost(variants, `https://example.test/${'%c3'.repeat(660)}`), short * 5 + 200, 'variants');
});
