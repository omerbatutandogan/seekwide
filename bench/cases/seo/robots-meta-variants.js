import { page } from '../page.js';

const LISTED = ['/press', '/releases', '/guestbook', '/map'];

export default {
  id: 'robots-meta-variants',
  about: 'Robots meta tags beyond name="robots" content="noindex": a tag for Googlebot, for Google News only, NONE, a tag in the body, a tag in a comment.',
  source: [
    'docs/CHECKS-SPEC.md: seo.indexing.homepage_noindex, seo.indexing.noindex_in_sitemap, seo.title.missing',
    'https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag',
  ],
  routes: {
    '/': page({
      title: 'Harbour office of Brackwater',
      path: '/',
      head: '<meta name="robots" content="index, follow, max-image-preview:large">\n<meta name="googlebot" content="noindex">',
      body: `<ul>${[...LISTED, '/old-prices'].map((path) => `<li><a href="${path}">Read more: ${path.slice(1)}</a></li>`).join('')}</ul>`,
    }),
    '/sitemap.xml': {
      headers: { 'content-type': 'application/xml; charset=utf-8' },
      body: `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${LISTED.map((path) => `<url><loc>{origin}${path}</loc></url>`).join('\n')}
</urlset>`,
    },
    '/press': page({ title: 'Press photos of the harbour', path: '/press', head: '<META NAME="ROBOTS" CONTENT="NONE">' }),
    '/releases': page({ title: 'Press releases of the harbour office', path: '/releases', head: '<meta name="googlebot-news" content="noindex">' }),
    '/guestbook': page({
      title: 'Guestbook of the harbour office',
      path: '/guestbook',
      body: '<div class="html-widget"><meta name="robots" content="noindex"><p>Write us a line.</p></div>',
    }),
    '/map': page({ title: 'Map of the harbour', path: '/map', head: '<!-- while we build: <meta name="robots" content="noindex, nofollow"> -->' }),
    '/old-prices': {
      body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"></head>
<body><h1>Prices until last year</h1><p>These prices no longer apply. They stay here for people who still hold a voucher.</p><a href="/">Home</a></body></html>`,
    },
  },
  expect: [
    { check: 'seo.indexing.homepage_noindex', path: '/', result: 'fail', why: 'With rules for several crawlers "the search engine will use the sum of the negative rules", so Googlebot reads noindex.' },
    { check: 'seo.indexing.noindex_in_sitemap', path: '/press', result: 'fail', why: 'none is "Equivalent to noindex, nofollow", and the name and content attributes are case-insensitive.' },
    { check: 'seo.indexing.noindex_in_sitemap', path: '/releases', result: 'quiet', why: 'googlebot-news addresses news results only; the page stays in web search.' },
    { check: 'seo.indexing.noindex_in_sitemap', path: '/guestbook', result: 'fail', why: 'Google Search "will respect robots meta tags in the body section of an HTML document as well".' },
    { check: 'seo.indexing.noindex_in_sitemap', path: '/map', result: 'quiet', why: 'The noindex tag is inside an HTML comment, so it is not an element of the page.' },
    { check: 'seo.title.missing', path: '/old-prices', result: 'quiet', why: 'The page is noindex, and only indexable pages are asked for a title.' },
  ],
};
