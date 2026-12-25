import { page } from '../page.js';

const lamps = page({
  title: 'Ship lamps in brass and copper',
  path: '/shop/lamps',
  body: '<ul><li>Masthead lamp</li><li>Cabin lamp</li><li>Anchor lamp</li></ul>',
});
const ropes = page({
  title: 'Ropes by the metre',
  path: '/shop/ropes',
  canonical: null,
  body: '<ul><li>Hemp rope</li><li>Cotton rope</li><li>Mooring line</li></ul>',
});
const anchors = page({
  title: 'Delta anchors up to ten kilos',
  path: '/shop/anchors',
  canonical: '{origin}/shop/anchors?size=10&amp;type=delta',
});

export default {
  id: 'faceted-listing',
  about: 'Filtered and sorted views of a product list: with a canonical link to the plain list, without any canonical link, and as a page of its own.',
  source: [
    'docs/CHECKS-SPEC.md: seo.title.duplicate, seo.content.duplicate_body, seo.sitemap.url_canonicalized',
    'https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls',
    'https://www.sitemaps.org/protocol.html#escaping',
  ],
  routes: {
    '/': page({
      title: 'Brackwater chandlery',
      path: '/',
      body: `<ul>
<li><a href="/shop/lamps">Lamps</a>: <a href="/shop/lamps?color=brass">brass</a>, <a href="/shop/lamps?color=brass&amp;sort=price">brass, cheapest first</a></li>
<li><a href="/shop/ropes">Ropes</a>: <a href="/shop/ropes?view=list">as a list</a></li>
<li><a href="/shop/anchors?size=10&amp;type=delta">Delta anchors</a></li>
</ul>`,
    }),
    '/sitemap.xml': {
      headers: { 'content-type': 'application/xml; charset=utf-8' },
      body: `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>{origin}/shop/lamps</loc></url>
<url><loc>{origin}/shop/lamps?color=brass&amp;sort=price</loc></url>
<url><loc>{origin}/shop/anchors?size=10&amp;type=delta</loc></url>
</urlset>`,
    },
    '/shop/lamps': lamps,
    '/shop/lamps?color=brass': lamps,
    '/shop/lamps?color=brass&sort=price': lamps,
    '/shop/ropes': ropes,
    '/shop/ropes?view=list': ropes,
    '/shop/anchors': anchors,
    '/shop/anchors?size=10&type=delta': anchors,
  },
  expect: [
    { check: 'seo.title.duplicate', path: '/shop/lamps', result: 'quiet', why: 'The other pages with this title name /shop/lamps as their canonical URL, so they are not indexable pages of their own.' },
    { check: 'seo.content.duplicate_body', path: '/shop/lamps?color=brass', result: 'quiet', why: 'Its canonical link points to /shop/lamps, which is what Google asks for on a duplicate.' },
    { check: 'seo.sitemap.url_canonicalized', path: '/shop/lamps?color=brass&sort=price', result: 'fail', why: 'The sitemap lists this address (&amp; stands for &), and its canonical link names /shop/lamps.' },
    { check: 'seo.content.duplicate_body', path: '/shop/ropes', result: 'fail', why: '/shop/ropes?view=list has the same text, and neither names a canonical URL.' },
    { check: 'seo.title.duplicate', path: '/shop/ropes?view=list', result: 'fail', why: '/shop/ropes has the same title, and neither names a canonical URL.' },
    { check: 'seo.sitemap.url_canonicalized', path: '/shop/anchors?size=10&type=delta', result: 'quiet', why: 'Once &amp; is read as & in the sitemap and in the href, the canonical link names the listed address itself.' },
  ],
};
