import { page } from '../page.js';

export default {
  id: 'robots-merged-groups',
  about: 'robots.txt is reached through a redirect and has two groups for Googlebot: the first blocks everything, the second allows it again.',
  source: [
    'docs/CHECKS-SPEC.md: seo.robots.disallow_all, seo.robots.unreachable, seo.sitemap.missing',
    'https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec (groups for one user agent are combined; "in case of conflicting rules, Google uses the least restrictive rule"; redirects are followed)',
  ],
  routes: {
    '/robots.txt': { status: 302, headers: { location: '/static/robots.txt' }, body: '' },
    '/static/robots.txt': {
      headers: { 'content-type': 'text/plain; charset=utf-8' },
      body: `# added by the hosting package
User-agent: Googlebot
Disallow: /

# added by us
User-agent: Googlebot
Allow: /
Disallow: /office/

User-agent: *
Disallow: /office/
`,
    },
    '/': page({ title: 'Rope works of Brackwater', path: '/', body: '<a href="/visit">Visit us</a> <a href="/sitemap">All pages</a>' }),
    '/visit': page({ title: 'Visit the rope works', path: '/visit' }),
    '/sitemap': page({ title: 'All pages of the rope works', path: '/sitemap', body: '<ul><li><a href="/">Start</a></li><li><a href="/visit">Visit</a></li></ul>' }),
  },
  expect: [
    {
      check: 'seo.robots.disallow_all',
      path: '/robots.txt',
      page: false,
      result: 'quiet',
      why: 'Google combines both groups for Googlebot, and of "Allow: /" and "Disallow: /", which are equally specific, the less restrictive one wins.',
    },
    { check: 'seo.robots.unreachable', path: '/robots.txt', page: false, result: 'quiet', why: 'One redirect leads to a file that answers 200, and Google follows at least five.' },
    { check: 'seo.sitemap.missing', path: null, result: 'fail', why: 'robots.txt names no sitemap and /sitemap.xml answers 404; the page /sitemap is a list for readers, not a sitemap file.' },
  ],
};
