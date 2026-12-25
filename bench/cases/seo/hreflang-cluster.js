import { page } from '../page.js';

/** @param {Record<string, string>} set language code to path */
const alternates = (set) => Object.entries(set).map(([code, path]) => `<link rel="alternate" hreflang="${code}" href="{origin}${path}">`).join('\n');
const header = (set) => Object.entries(set).map(([code, path]) => `<{origin}${path}>; rel="alternate"; hreflang="${code}"`).join(', ');

const PATHS = ['/en/rooms', '/de/zimmer', '/en/prices', '/de/preise', '/fr/tarifs', '/en/pool', '/de/schwimmbad', '/en/contact', '/en/menu', '/de/speisekarte'];

const pool = page({
  lang: 'de',
  title: 'Schwimmbad mit Meerwasser',
  path: '/de/schwimmbad',
  head: alternates({ en: '/en/pool', de: '/de/schwimmbad' }),
});

export default {
  id: 'hreflang-cluster',
  about: 'Language versions that point to each other through link elements and through the Link header, and sets with a missing return link, a missing self link, a head that ends early and a version folded into another.',
  source: [
    'docs/CHECKS-SPEC.md: seo.hreflang.no_return, .self_missing, .outside_head, .target_not_ok, .x_default_missing',
    'https://developers.google.com/search/docs/specialty/international/localized-versions',
    'https://developers.google.com/search/docs/crawling-indexing/valid-page-metadata',
  ],
  routes: {
    '/': page({ title: 'Hotel Shearwater', path: '/', body: `<ul>${PATHS.map((path) => `<li><a href="${path}">${path.slice(1)}</a></li>`).join('')}</ul>` }),
    '/en/rooms': page({ title: 'Rooms with a harbour view', path: '/en/rooms', head: alternates({ en: '/en/rooms', de: '/de/zimmer' }) }),
    '/de/zimmer': page({ lang: 'de', title: 'Zimmer mit Hafenblick', path: '/de/zimmer', headers: { link: header({ en: '/en/rooms', de: '/de/zimmer' }) } }),
    '/en/prices': page({ title: 'Prices per night', path: '/en/prices', head: alternates({ en: '/en/prices', de: '/de/preise', fr: '/fr/tarifs' }) }),
    '/de/preise': page({ lang: 'de', title: 'Preise pro Nacht', path: '/de/preise', head: alternates({ en: '/en/prices', fr: '/fr/tarifs' }) }),
    '/fr/tarifs': page({ lang: 'fr', title: 'Tarifs par nuit', path: '/fr/tarifs', head: alternates({ fr: '/fr/tarifs', de: '/de/preise' }) }),
    '/en/pool': page({ title: 'Seawater pool', path: '/en/pool', head: alternates({ en: '/en/pool', de: '/de/schwimmbad' }) }),
    '/de/schwimmbad': {
      ...pool,
      body: pool.body.replace('<link rel="alternate"', '<iframe src="https://tags.example/ns.html?id=T-1" height="0" width="0" style="display:none"></iframe>\n<link rel="alternate"'),
    },
    '/en/contact': page({
      title: 'Contact the front desk',
      path: '/en/contact',
      body: '<ul class="languages"><li><a rel="alternate" hreflang="deutsch" href="/de/zimmer">Deutsch</a></li><li><a rel="alternate" hreflang="francais" href="/fr/tarifs">Français</a></li></ul>',
    }),
    '/en/menu': page({ title: 'Menu of the hotel kitchen', path: '/en/menu', head: alternates({ en: '/en/menu', de: '/de/speisekarte' }) }),
    '/de/speisekarte': page({
      lang: 'de',
      title: 'Speisekarte der Hotelküche',
      path: '/de/speisekarte',
      canonical: '{origin}/en/menu',
      head: alternates({ en: '/en/menu', de: '/de/speisekarte' }),
    }),
  },
  expect: [
    { check: 'seo.hreflang.no_return', path: '/en/rooms', result: 'quiet', why: '/de/zimmer points back in its Link header, which Google reads the same way as link elements.' },
    { check: 'seo.hreflang.self_missing', path: '/de/zimmer', result: 'quiet', why: 'The second link of its Link header names the page itself.' },
    { check: 'seo.hreflang.no_return', path: '/en/prices', match: '/fr/tarifs', result: 'fail', why: '/fr/tarifs names the French and the German version only: "If two pages don\'t both point to each other, the tags will be ignored."' },
    { check: 'seo.hreflang.self_missing', path: '/de/preise', result: 'fail', why: 'The page names the English and the French version, and "Each language version must list itself".' },
    { check: 'seo.hreflang.outside_head', path: '/de/schwimmbad', result: 'fail', why: 'An iframe is no head element: it ends the head, so the hreflang links after it are in the body.' },
    { check: 'seo.hreflang.self_missing', path: '/en/contact', result: 'quiet', why: 'hreflang on a link readers click is no annotation; only link elements and the Link header are.' },
    { check: 'seo.hreflang.target_not_ok', path: '/en/menu', match: '/de/speisekarte', result: 'fail', why: 'The German version names the English one as its canonical URL, so it is not an indexable page of its own.' },
    { check: 'seo.hreflang.x_default_missing', path: '/', result: 'fail', why: 'The site uses hreflang, and none of its pages has an x-default annotation.' },
  ],
};
