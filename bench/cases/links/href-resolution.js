import { page } from '../page.js';

const sitemap = (...paths) => ({
  headers: { 'content-type': 'application/xml; charset=utf-8' },
  body: `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map((path) => `<url><loc>{origin}${path}</loc></url>`).join('\n')}
</urlset>`,
});

export default {
  id: 'href-resolution',
  about: 'Where a link leads depends on how the browser reads its href: a base element, spaces around the address, an e-mail address without mailto:.',
  source: [
    'docs/CHECKS-SPEC.md: links.internal.broken, links.orphan.sitemap_only',
    'https://html.spec.whatwg.org/multipage/urls-and-fetching.html#document-base-url',
    'https://url.spec.whatwg.org/#concept-basic-url-parser',
  ],
  routes: {
    '/': page({
      title: 'Nordkai boat house',
      path: '/',
      body: `<ul>
<li><a href="/rental/">Boats and gear for rent</a></li>
<li><a href=" /contact ">How to find the boat house</a></li>
</ul>
<p>Or write to <a href="bookings@nordkai.test">bookings@nordkai.test</a>, we answer the same day.</p>`,
    }),
    '/contact': page({ title: 'How to find the boat house', path: '/contact', body: '<a href="/">Nordkai boat house</a>' }),
    '/bookings@nordkai.test': page({ title: 'Page not found', path: '/bookings@nordkai.test', status: 404 }),
    '/rental/': page({
      title: 'Boats and gear for rent',
      path: '/rental/',
      head: '<base target="_top">\n<base href="/shop/">',
      body: `<ul>
<li><a href="sails">Spare sails</a></li>
<li><a href="oars">Oars and paddles</a></li>
</ul>
<p><a href="/">Nordkai boat house</a></p>`,
    }),
    '/shop/sails': page({ title: 'Spare sails', path: '/shop/sails', body: '<a href="/">Nordkai boat house</a>' }),
    '/shop/oars': page({ title: 'Page not found', path: '/shop/oars', status: 404 }),
    '/rental/sails': page({ title: 'Page not found', path: '/rental/sails', status: 404 }),
    '/rental/oars': page({ title: 'Oars for hire by the day', path: '/rental/oars', body: '<a href="/">Nordkai boat house</a>' }),
    '/sitemap.xml': sitemap('/', '/contact', '/rental/', '/rental/oars', '/shop/sails'),
  },
  expect: [
    { check: 'links.internal.broken', path: '/', result: 'fail', match: 'bookings@nordkai.test', why: 'Without mailto: the href is a relative URL: the link opens /bookings@nordkai.test, which answers 404.' },
    { check: 'links.internal.broken', path: '/', result: 'quiet', match: 'contact', why: 'The URL standard removes the spaces around the address, so the link opens /contact, which answers 200.' },
    { check: 'links.internal.broken', path: '/rental/', result: 'fail', match: 'oars', why: 'The first base element that has an href sets the base to /shop/, so the link opens /shop/oars, which answers 404.' },
    { check: 'links.internal.broken', path: '/rental/', result: 'quiet', match: 'sails', why: 'With the base /shop/ the link opens /shop/sails, which answers 200; nothing links to /rental/sails.' },
    { check: 'links.orphan.sitemap_only', path: '/rental/oars', result: 'fail', why: 'The sitemap lists the page and no page links to it: the only link that looks like it opens /shop/oars.' },
    { check: 'links.orphan.sitemap_only', path: '/shop/sails', result: 'quiet', why: 'The rental page links to it through its base element.' },
  ],
};
