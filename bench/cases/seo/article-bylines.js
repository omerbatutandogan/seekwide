import { page } from '../page.js';

const PATHS = ['/crane', '/fog', '/nets', '/tide-tables', '/regatta', '/ferry', '/storm', '/authors/mira-holm'];
const jsonLd = (data) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;

export default {
  id: 'article-bylines',
  about: 'Authors in article markup: a node with a name and an @id that is described elsewhere in the graph, plain text, an empty name, several authors; and which types are articles.',
  source: [
    'docs/CHECKS-SPEC.md: seo.article.author_missing, .author_unlinked, .date_missing',
    'https://developers.google.com/search/docs/appearance/structured-data/article',
    'https://www.w3.org/TR/json-ld11/#flattened-document-form (objects with the same @id are one node, with the properties of all of them)',
  ],
  routes: {
    '/': page({ title: 'The Brackwater Lantern', path: '/', body: `<ul>${PATHS.map((path) => `<li><a href="${path}">Read: ${path.slice(1)}</a></li>`).join('')}</ul>` }),
    '/authors/mira-holm': page({ title: 'Mira Holm, harbour reporter', path: '/authors/mira-holm' }),
    '/crane': page({
      title: 'The crane turns a hundred',
      path: '/crane',
      head: jsonLd({
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'Article',
            '@id': '{origin}/crane#article',
            isPartOf: { '@id': '{origin}/crane' },
            author: { name: 'Mira Holm', '@id': '{origin}/#/schema/person/7c1' },
            headline: 'The crane turns a hundred',
            datePublished: '2026-03-02T08:00:00+00:00',
          },
          { '@type': 'WebPage', '@id': '{origin}/crane', url: '{origin}/crane', name: 'The crane turns a hundred' },
          { '@type': 'Person', '@id': '{origin}/#/schema/person/7c1', name: 'Mira Holm', url: '{origin}/authors/mira-holm' },
        ],
      }),
    }),
    '/fog': page({
      title: 'Three days of fog',
      path: '/fog',
      head: jsonLd({ '@context': 'https://schema.org', '@type': 'NewsArticle', headline: 'Three days of fog', author: 'Mira Holm', datePublished: '2026-10-11' }),
    }),
    '/nets': page({
      title: 'Who still mends nets by hand',
      path: '/nets',
      head: jsonLd({ '@context': 'https://schema.org', '@type': 'Article', headline: 'Who still mends nets by hand', author: { '@type': 'Person', name: '' }, datePublished: '2026-05-20' }),
    }),
    '/tide-tables': page({
      title: 'How to use our tide tables',
      path: '/tide-tables',
      head: jsonLd({ '@context': 'https://schema.org', '@type': 'TechArticle', headline: 'How to use our tide tables', proficiencyLevel: 'Beginner' }),
    }),
    '/regatta': page({
      title: 'Seven boats at the regatta',
      path: '/regatta',
      head: jsonLd([
        { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'News', item: '{origin}/' }] },
        { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: 'Seven boats at the regatta', datePublished: '2026-08-01' },
      ]),
    }),
    '/ferry': page({
      title: 'A new engine for the ferry',
      path: '/ferry',
      head: jsonLd({
        '@context': 'https://schema.org',
        '@type': 'NewsArticle',
        headline: 'A new engine for the ferry',
        datePublished: '2026-06-14',
        author: [
          { '@type': 'Person', name: 'Ole Brandt' },
          { '@type': 'Person', name: 'Mira Holm', sameAs: ['https://social.example/@mira'] },
        ],
      }),
    }),
    '/storm': page({
      title: 'The storm of November',
      path: '/storm',
      head: jsonLd({
        '@context': 'https://schema.org',
        '@type': ['NewsArticle', 'ReportageNewsArticle'],
        headline: 'The storm of November',
        dateModified: '2026-11-19T18:20:00+00:00',
        author: { '@type': 'Person', name: 'Mira Holm', url: '{origin}/authors/mira-holm' },
      }),
    }),
  },
  expect: [
    { check: 'seo.article.author_unlinked', path: '/crane', result: 'quiet', why: 'The author and the Person at the end of the graph have the same @id, so they are one node, and it has a url.' },
    { check: 'seo.article.author_missing', path: '/fog', result: 'quiet', why: 'An author given as text is named.' },
    { check: 'seo.article.author_unlinked', path: '/fog', result: 'fail', why: 'An author given as text has neither url nor sameAs.' },
    { check: 'seo.article.author_missing', path: '/nets', result: 'fail', why: 'The author object has an empty name.' },
    { check: 'seo.article.author_missing', path: '/tide-tables', result: 'quiet', why: 'TechArticle is not one of the three types Google reads as an article (Article, NewsArticle, BlogPosting).' },
    { check: 'seo.article.author_missing', path: '/regatta', result: 'fail', why: 'The second object of the block is a BlogPosting without an author.' },
    { check: 'seo.article.author_unlinked', path: '/ferry', result: 'quiet', why: 'One of the two authors has a sameAs link, which Google accepts in place of url.' },
    { check: 'seo.article.date_missing', path: '/storm', result: 'fail', why: 'One of its types is NewsArticle, and it gives dateModified but no datePublished.' },
  ],
};
