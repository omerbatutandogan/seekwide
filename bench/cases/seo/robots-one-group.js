import { page } from '../page.js';

export default {
  id: 'robots-one-group',
  about: 'A Sitemap line stands between two User-agent lines of robots.txt, so the Disallow meant for one crawler blocks Googlebot too.',
  source: [
    'docs/CHECKS-SPEC.md: seo.robots.disallow_all, seo.sitemap.missing, seo.sitemap.file_error',
    'https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec',
    'https://developers.google.com/search/docs/crawling-indexing/sitemaps/news-sitemap',
  ],
  routes: {
    '/robots.txt': {
      headers: { 'content-type': 'text/plain; charset=utf-8' },
      body: `# Quayside Inn
User-agent: Googlebot
Sitemap: {origin}/sitemap-pages.xml

User-agent: mirrorbot
Disallow: /

User-agent: *
Disallow: /office/
`,
    },
    '/sitemap-pages.xml': {
      headers: { 'content-type': 'application/xml; charset=utf-8' },
      body: `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
<url><loc>{origin}/</loc><xhtml:link rel="alternate" hreflang="en" href="{origin}/"/></url>
<url>
<loc>{origin}/rooms</loc>
<news:news>
<news:publication><news:name>Quayside Inn</news:name><news:language>en</news:language></news:publication>
<news:publication_date>2026-12-20</news:publication_date>
<news:title>Rooms above the quay</news:title>
</news:news>
</url>
</urlset>`,
    },
    '/': page({ title: 'Quayside Inn', path: '/', body: '<a href="/rooms">Rooms</a>' }),
    '/rooms': page({ title: 'Rooms above the quay', path: '/rooms', body: '<a href="/">Start</a>' }),
  },
  expect: [
    {
      check: 'seo.robots.disallow_all',
      path: '/robots.txt',
      page: false,
      result: 'fail',
      why: 'Only allow, disallow and user-agent lines count for groups; Google\'s example with a sitemap line between two user agents is "treated as one group", so "Disallow: /" holds for Googlebot.',
    },
    { check: 'seo.sitemap.missing', path: null, result: 'quiet', why: 'robots.txt names a sitemap; the sitemap field "isn\'t tied to any specific user agent".' },
    { check: 'seo.sitemap.file_error', path: '/sitemap-pages.xml', page: false, result: 'quiet', why: 'The file is a valid urlset; the news and xhtml elements belong to namespaces that Google documents for sitemaps.' },
  ],
};
