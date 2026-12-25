import { page } from '../page.js';

const LISTED = ['/', '/autumn', '/winter', '/spring', '/summer', '/tickets'];

export default {
  id: 'robots-header-lines',
  about: 'X-Robots-Tag as servers send it: several lines, rules for one crawler only, a rule with a value of its own, other letter case, a header against a meta tag.',
  source: [
    'docs/CHECKS-SPEC.md: seo.indexing.noindex_in_sitemap, seo.indexing.homepage_noindex',
    'https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag',
  ],
  routes: {
    '/': page({
      title: 'Harbour tours by season',
      path: '/',
      headers: { 'x-robots-tag': ['googlebot: max-snippet:50', 'otherbot: noindex, nofollow'] },
      body: `<ul>${LISTED.slice(1).map((path) => `<li><a href="${path}">Tours: ${path.slice(1)}</a></li>`).join('')}</ul>`,
    }),
    '/sitemap.xml': {
      headers: { 'content-type': 'application/xml; charset=utf-8' },
      body: `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${LISTED.map((path) => `<url><loc>{origin}${path}</loc></url>`).join('\n')}
</urlset>`,
    },
    '/autumn': page({ title: 'Autumn tours in the mist', path: '/autumn', headers: { 'x-robots-tag': ['otherbot: nofollow', 'noindex'] } }),
    '/winter': page({ title: 'Winter tours with hot soup', path: '/winter', headers: { 'x-robots-tag': ['googlebot: nofollow', 'otherbot: noindex, nofollow'] } }),
    '/spring': page({ title: 'Spring tours for bird watchers', path: '/spring', headers: { 'x-robots-tag': 'max-snippet:20, noindex' } }),
    '/summer': page({ title: 'Summer tours until sunset', path: '/summer', headers: { 'x-robots-tag': 'GoogleBot: NoIndex' } }),
    '/tickets': page({ title: 'Tickets for all tours', path: '/tickets', head: '<meta name="robots" content="index, follow">', headers: { 'x-robots-tag': 'noindex' } }),
  },
  expect: [
    { check: 'seo.indexing.homepage_noindex', path: '/', result: 'quiet', why: 'The noindex line names otherbot; the googlebot line only limits the snippet. A user agent before the rules limits them to that crawler.' },
    { check: 'seo.indexing.noindex_in_sitemap', path: '/autumn', result: 'fail', why: 'The second line names no user agent, and "Rules specified without a user agent are valid for all crawlers."' },
    { check: 'seo.indexing.noindex_in_sitemap', path: '/winter', result: 'quiet', why: "These are the two lines of Google's own example: nofollow for googlebot, noindex for otherbot only." },
    { check: 'seo.indexing.noindex_in_sitemap', path: '/spring', result: 'fail', why: 'max-snippet is a rule with a value, not a user agent, so the noindex after it is for all crawlers.' },
    { check: 'seo.indexing.noindex_in_sitemap', path: '/summer', result: 'fail', why: '"The HTTP header, the user agent name, and the specified values are not case sensitive."' },
    { check: 'seo.indexing.noindex_in_sitemap', path: '/tickets', result: 'fail', why: 'The meta tag says index and the header noindex: "In the case of conflicting robots rules, the more restrictive rule applies."' },
  ],
};
