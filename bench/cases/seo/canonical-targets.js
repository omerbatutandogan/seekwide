import { page } from '../page.js';

const tides = page({ title: "Today's tides at the pier", path: '/today%27s-tides' });

export default {
  id: 'canonical-targets',
  about: 'Where a canonical link leads: to a redirect, to a noindex page, to the page itself in another spelling, through a base element, or nowhere.',
  source: [
    'docs/CHECKS-SPEC.md: seo.canonical.target_not_ok, seo.canonical.invalid, seo.canonical.relative, seo.sitemap.url_canonicalized, and the term "names the page itself"',
    'https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls',
    'https://html.spec.whatwg.org/multipage/semantics.html#the-base-element',
  ],
  routes: {
    '/': page({
      title: 'Pier shop of Brackwater',
      path: '/',
      body: `<ul>
<li><a href="/sale">Sale</a> (<a href="/sale/">old address</a>)</li>
<li><a href="/summer">Summer</a>, <a href="/summer-2025">last summer</a></li>
<li><a href="/today's-tides">Today's tides</a></li>
<li><a href="/en/about/">About us</a></li>
<li><a href="/blank">Gift cards</a></li>
<li><a href="/spaced">Opening hours</a></li>
</ul>`,
    }),
    '/sitemap.xml': {
      headers: { 'content-type': 'application/xml; charset=utf-8' },
      body: `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>{origin}/</loc></url>
<url><loc>{origin}/today&apos;s-tides</loc></url>
<url><loc>{origin}/en/about/</loc></url>
</urlset>`,
    },
    '/sale': page({ title: 'Sale of the season', path: '/sale', canonical: '{origin}/sale/' }),
    '/sale/': { status: 301, headers: { location: '/sale' }, body: '' },
    '/summer': page({ title: 'Summer goods', path: '/summer', canonical: '{origin}/summer-2025' }),
    '/summer-2025': page({ title: 'Summer goods of 2025', path: '/summer-2025', head: '<meta name="robots" content="noindex">' }),
    "/today's-tides": tides,
    '/today%27s-tides': tides,
    '/en/about/': page({
      title: 'About the pier shop',
      path: '/en/about/',
      canonical: null,
      head: '<base href="{origin}/en/">\n<link rel="canonical" href="about/">',
    }),
    '/blank': page({ title: 'Gift cards for the pier shop', path: '/blank', canonical: '' }),
    '/spaced': page({ title: 'Opening hours of the pier shop', path: '/spaced', canonical: '\n    {origin}/spaced\n  ' }),
  },
  expect: [
    { check: 'seo.canonical.target_not_ok', path: '/sale', result: 'fail', why: 'The canonical names /sale/, which redirects back to /sale, so the target does not answer 200.' },
    { check: 'seo.canonical.target_not_ok', path: '/summer', result: 'fail', why: 'The canonical names a page that is noindex.' },
    { check: 'seo.canonical.target_not_ok', path: "/today's-tides", result: 'quiet', why: "An address with ' and one with %27 name the same page, so the canonical does not point elsewhere." },
    { check: 'seo.sitemap.url_canonicalized', path: "/today's-tides", result: 'quiet', why: "The sitemap's &apos; is an apostrophe and the canonical's %27 too: the listed page names itself." },
    { check: 'seo.canonical.relative', path: '/en/about/', result: 'fail', why: 'The canonical href is about/, which does not start with http:// or https://.' },
    { check: 'seo.sitemap.url_canonicalized', path: '/en/about/', result: 'quiet', why: 'With the base element, about/ resolves to /en/about/, the page itself.' },
    { check: 'seo.canonical.invalid', path: '/blank', result: 'fail', why: 'The canonical href is empty.' },
    { check: 'seo.canonical.relative', path: '/spaced', result: 'quiet', why: 'The href is an absolute URL once the spaces around it are trimmed, as HTML allows for a URL attribute.' },
  ],
};
