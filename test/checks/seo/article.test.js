import assert from 'node:assert/strict';
import { test } from 'node:test';

import { SITE, makePage } from '../../helpers/factories.js';
import { parseJsonLd } from '../../../plugin/server/src/extract/jsonld.js';
import { audit } from './helpers.js';

/** A page whose JSON-LD is `data`, read by the real parser. @param {string} path @param {unknown} data */
const page = (path, data) => makePage({ url: `${SITE}${path}`, jsonld: [parseJsonLd(JSON.stringify(data), 3)] });

const FULL = {
  '@context': 'https://schema.org', '@type': 'BlogPosting', headline: 'Fixing pipes',
  author: [{ '@type': 'Person', name: 'Ada', url: `${SITE}/authors/ada` }, { '@type': 'Person', name: 'Bo' }],
  datePublished: '2026-11-20T08:00:00+03:00', dateModified: '2026-11-21T08:00:00+03:00',
};

test('Article, NewsArticle and BlogPosting are read with their authors and dates, also in @graph', () => {
  const [article] = parseJsonLd(JSON.stringify(FULL), 1).articles ?? [];
  assert.deepEqual(article, { type: 'BlogPosting', authors: 2, named_authors: 2, linked_authors: 1, date_published: true, date_modified: true });
  const graph = parseJsonLd(JSON.stringify({ '@graph': [{ '@type': 'WebPage' }, { '@type': ['schema:NewsArticle'], author: 'Ada Lovelace' }] }), 1).articles ?? [];
  assert.deepEqual(graph, [{ type: 'schema:NewsArticle', authors: 1, named_authors: 1, linked_authors: 0, date_published: false, date_modified: false }]);
  assert.deepEqual(parseJsonLd('{"@type":"TechArticle"}', 1).articles, [], 'only the three types Google names');
  assert.deepEqual(parseJsonLd('not json', 1).articles, []);
});

test('a complete article passes; a page without Article markup is no unit', () => {
  for (const id of ['seo.article.author_missing', 'seo.article.author_unlinked', 'seo.article.date_missing']) {
    const { stat } = audit(id, { pages: [page('/blog/pipes', FULL), page('/', { '@type': 'Organization', name: 'Acme' })] });
    assert.deepEqual([stat.applicable, stat.failed], [1, 0], id);
  }
});

test('seo.article.author_missing: no author, or authors without a name', () => {
  const { stat, findings } = audit('seo.article.author_missing', { pages: [page('/a', { '@type': 'Article' }), page('/b', { '@type': 'Article', author: { '@type': 'Person', url: `${SITE}/x` } })] });
  assert.deepEqual([stat.applicable, stat.failed], [2, 2]);
  assert.equal(findings[0].severity, 'info');
  assert.equal(findings[0].line, 3);
  assert.deepEqual(findings.map((finding) => finding.evidence.observed), [{ type: 'Article', authors: 0, named_authors: 0 }, { type: 'Article', authors: 1, named_authors: 0 }]);
});

test('an author given as a reference (@id) to a Person in the same block is read as that Person', () => {
  // Regression: a site wrote its BlogPosting in an @graph with "author": {"@id": ".../#person"} and the Person, with its
  // name and sameAs, as another node of the graph. The reference has no name of its own, so it was reported as unnamed.
  const person = { '@type': 'Person', '@id': `${SITE}/#person`, name: 'Ada', sameAs: ['https://social.example/ada'] };
  const graph = (/** @type {unknown} */ author) => ({ '@context': 'https://schema.org', '@graph': [person, { '@type': 'BlogPosting', author, datePublished: '2026-11-20' }] });
  const [resolved] = parseJsonLd(JSON.stringify(graph({ '@id': `${SITE}/#person` })), 1).articles ?? [];
  assert.deepEqual([resolved.authors, resolved.named_authors, resolved.linked_authors], [1, 1, 1]);
  const [unknown] = parseJsonLd(JSON.stringify(graph({ '@id': `${SITE}/#someone-else` })), 1).articles ?? [];
  assert.deepEqual([unknown.authors, unknown.named_authors, unknown.linked_authors], [1, 0, 0], 'a reference to no object of the block stays unnamed');
  const [own] = parseJsonLd(JSON.stringify(graph({ '@id': `${SITE}/#person`, name: 'Bo' })), 1).articles ?? [];
  assert.deepEqual([own.named_authors, own.linked_authors], [1, 0], 'an author with a name of its own is read as written');

  const missing = audit('seo.article.author_missing', { pages: [page('/blog/a', graph({ '@id': `${SITE}/#person` })), page('/blog/b', graph({ '@id': `${SITE}/#nobody` }))] });
  assert.deepEqual([missing.stat.applicable, missing.stat.failed], [2, 1]);
  assert.equal(missing.findings[0].url, `${SITE}/blog/b`);
  const unlinked = audit('seo.article.author_unlinked', { pages: [page('/blog/a', graph({ '@id': `${SITE}/#person` }))] });
  assert.deepEqual([unlinked.stat.applicable, unlinked.stat.failed], [1, 0]);
});

test('seo.article.author_unlinked: an author with a name and an @id has the link of the object that describes it', () => {
  const graph = (/** @type {string} */ name) => ({ '@graph': [
    { '@type': 'BlogPosting', author: { '@id': '#writer', name }, datePublished: '2026-12-01' },
    { '@type': 'Person', '@id': '#writer', name: 'Deniz Ak', sameAs: ['https://social.test/deniz'] },
  ] });
  const { stat, failed } = audit('seo.article.author_unlinked', { pages: [page('/same', graph('Deniz Ak')), page('/other', graph('Ece Su'))] });
  assert.deepEqual([stat.applicable, failed], [2, [`${SITE}/other`]], 'the link of another name is not hers');
});

test('seo.article.author_unlinked: named authors with no url or sameAs; sameAs is enough', () => {
  const plain = { '@type': 'NewsArticle', author: [{ '@type': 'Person', name: 'Ada' }, 'Bo'], datePublished: '2026-11-20' };
  const { stat, findings } = audit('seo.article.author_unlinked', { pages: [page('/a', plain), page('/b', { '@type': 'Article' })] });
  assert.deepEqual([stat.applicable, stat.failed], [1, 1], 'an article without a named author is author_missing\'s');
  assert.deepEqual(findings[0].evidence.observed, { type: 'NewsArticle', named_authors: 2, linked_authors: 0 });
  const sameAs = { ...plain, author: { '@type': 'Person', name: 'Ada', sameAs: ['https://social.test/ada'] } };
  assert.equal(audit('seo.article.author_unlinked', { pages: [page('/a', sameAs)] }).stat.failed, 0);
});

test('seo.article.date_missing: no datePublished', () => {
  const { stat, findings } = audit('seo.article.date_missing', { pages: [page('/a', { ...FULL, datePublished: undefined })] });
  assert.deepEqual([stat.applicable, stat.failed], [1, 1]);
  assert.deepEqual(findings[0].evidence.observed, { type: 'BlogPosting', date_modified: true });
});

test('a crawl made before rule set 0.2.4 skips the article checks', () => {
  const old = makePage({ url: `${SITE}/a`, jsonld: [{ ...parseJsonLd(JSON.stringify(FULL), 1), articles: undefined }] });
  assert.equal(audit('seo.article.author_missing', { pages: [old] }).stat.status, 'skipped');
});
