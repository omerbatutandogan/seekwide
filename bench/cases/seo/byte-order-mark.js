import { page } from '../page.js';

const BOM = '\ufeff';
const withBom = (route) => ({ ...route, body: BOM + route.body });

export default {
  id: 'byte-order-mark',
  about: 'robots.txt, the sitemap and one page were saved by an editor that puts a UTF-8 byte order mark first.',
  source: [
    'docs/CHECKS-SPEC.md: seo.robots.disallow_all, seo.sitemap.file_error, seo.indexing.noindex_in_sitemap, seo.canonical.outside_head',
    'https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec',
    'https://html.spec.whatwg.org/multipage/syntax.html#writing',
    'https://www.w3.org/TR/xml/#charencoding',
  ],
  routes: {
    '/robots.txt': withBom({
      headers: { 'content-type': 'text/plain' },
      body: 'User-agent: Googlebot\r\nDisallow: /\r\n\r\nUser-agent: *\r\nDisallow: /cgi-bin/\r\n',
    }),
    '/sitemap.xml': withBom({
      headers: { 'content-type': 'application/xml' },
      body: `<?xml version="1.0" encoding="UTF-8"?>\r
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\r
<url><loc>{origin}/timetable</loc></url>\r
<url><loc>{origin}/draft</loc></url>\r
</urlset>\r
`,
    }),
    '/': page({ title: 'Ferry to the islands', path: '/', body: '<a href="/timetable">Timetable</a> <a href="/draft">Next year</a>' }),
    '/timetable': withBom(page({ title: 'Timetable of the island ferry', path: '/timetable' })),
    '/draft': page({ title: 'Timetable for next year, draft', path: '/draft', head: '<meta name="robots" content="noindex">' }),
  },
  expect: [
    {
      check: 'seo.robots.disallow_all',
      path: '/robots.txt',
      page: false,
      result: 'fail',
      why: 'Google ignores the byte order mark at the beginning of robots.txt, so the first line opens the Googlebot group and "Disallow: /" belongs to it.',
    },
    { check: 'seo.sitemap.file_error', path: '/sitemap.xml', page: false, result: 'quiet', why: 'XML 1.0 lets a UTF-8 file begin with a byte order mark; it is not part of the markup.' },
    { check: 'seo.indexing.noindex_in_sitemap', path: '/draft', result: 'fail', why: 'The sitemap lists the page and its robots meta tag says noindex.' },
    { check: 'seo.canonical.outside_head', path: '/timetable', result: 'quiet', why: 'The HTML standard allows one byte order mark before the doctype; it opens no body, so the canonical is in the head.' },
  ],
};
