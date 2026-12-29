import { page } from '../page.js';

const PATHS = ['/guide', '/tides', '/moorings,north', '/berths', '/fees', '/fees-2026', '/caf%C3%A9'];

const cafe = page({
  title: 'The café on the north quay',
  path: '/café',
  headers: { link: '<{origin}/caf%c3%a9>; rel="canonical"' },
});

export default {
  id: 'canonical-link-header',
  about: 'Canonical URLs in the Link header: among other links, with a comma in the URL, in capitals, relative, and next to a link element.',
  source: [
    'docs/CHECKS-SPEC.md: seo.canonical.missing, seo.canonical.multiple, seo.canonical.relative',
    'https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls',
    'https://www.rfc-editor.org/rfc/rfc8288#section-3',
    'https://www.rfc-editor.org/rfc/rfc3986#section-6.2.2.1',
  ],
  routes: {
    '/': page({
      title: 'Harbour handbook of Brackwater',
      path: '/',
      body: `<ul>${PATHS.map((path) => `<li><a href="${path}">Chapter ${path.slice(1)}</a></li>`).join('')}</ul>`,
    }),
    '/guide': page({
      title: 'Guide for first visits by boat',
      path: '/guide',
      canonical: null,
      headers: { link: ['</css/site.css>; rel=preload; as=style', '</guide>; rel="canonical"'] },
    }),
    '/tides': page({
      title: 'Tides and how to read them',
      path: '/tides',
      canonical: null,
      headers: {
        link: '<{origin}/api/>; rel="https://api.cms.example/", <{origin}/api/pages/12>; rel="alternate"; title="JSON"; type="application/json", <{origin}/?p=12>; rel=shortlink',
      },
    }),
    '/moorings,north': page({
      title: 'Moorings on the north side',
      path: '/moorings,north',
      canonical: null,
      headers: { link: '<{origin}/moorings,north>; rel=canonical' },
    }),
    '/berths': page({
      title: 'Berths for guests',
      path: '/berths',
      canonical: null,
      headers: { link: '<{origin}/files/berths.pdf>; rel="alternate"; type="application/pdf"; title="Berths, prices; map", <{origin}/berths>; REL="Canonical"' },
    }),
    '/fees': page({ title: 'Harbour fees', path: '/fees', headers: { link: '<{origin}/fees-2026>; rel="canonical"' } }),
    '/fees-2026': page({ title: 'Harbour fees for 2026', path: '/fees-2026' }),
    '/café': cafe,
    '/caf%C3%A9': cafe,
  },
  expect: [
    { check: 'seo.canonical.missing', path: '/guide', result: 'quiet', why: 'The second Link line names the page as canonical; the first is a preload.' },
    { check: 'seo.canonical.relative', path: '/guide', result: 'fail', why: '"As with the rel="canonical" link element, use absolute URLs in the rel="canonical" HTTP header"; this one is /guide.' },
    { check: 'seo.canonical.missing', path: '/tides', result: 'fail', why: 'The header only gives an API link, an alternate and a shortlink, and the page has no canonical link element.' },
    { check: 'seo.canonical.missing', path: '/moorings,north', result: 'quiet', why: 'RFC 8288 puts the target between < and >, so the comma in it does not end the link.' },
    { check: 'seo.canonical.missing', path: '/berths', result: 'quiet', why: 'The comma and semicolon stand in a quoted title, and parameter names and relation types ignore letter case (RFC 8288).' },
    { check: 'seo.canonical.multiple', path: '/fees', result: 'fail', why: 'The link element names /fees and the header /fees-2026: two canonical URLs for one page.' },
    { check: 'seo.canonical.multiple', path: '/caf%C3%A9', result: 'quiet', why: 'é, %C3%A9 and %c3%a9 are one URL (RFC 3986, 6.2.2.1), and a header and a link element that name the same URL are no conflict.' },
  ],
};
