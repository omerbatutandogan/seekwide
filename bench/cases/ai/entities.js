import { page } from '../page.js';

const ld = (data) => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...data })}</script>`;

export default {
  id: 'entities',
  about: 'Organisation markup of a site, its kiosk and its cafe on several pages: two names for one address, one name written in two ways, and other people\'s addresses in several places.',
  source: [
    'docs/CHECKS-SPEC.md: ai.entity.url_offsite, ai.entity.inconsistent, "Entities"',
    'https://developers.google.com/search/docs/appearance/structured-data/organization',
    'https://schema.org/TouristInformationCenter',
  ],
  routes: {
    '/': page({
      title: 'Harbour tours',
      path: '/',
      head: `${ld({
        '@graph': [
          { '@type': 'WebSite', '@id': '{origin}/#website', url: '{origin}/', name: 'Tours of the harbour' },
          {
            '@type': 'Organization',
            '@id': '{origin}/#organization',
            url: '{origin}',
            name: 'Harbour Tours Ltd',
            parentOrganization: { '@type': 'Organization', name: 'Quay Holding', url: 'https://quay-holding.test/' },
          },
          { '@type': 'Person', name: 'Mara Lindt', url: 'https://mara-lindt.test/' },
        ],
      })}
${ld({ '@type': 'Organization', name: 'Coast Tourism Board', url: 'https://coast-board.test/' })}`,
      body: '<ul><li><a href="/about">About us</a></li><li><a href="/kiosks">Kiosks</a></li><li><a href="/cafe">Cafe</a></li></ul>',
    }),
    '/about': page({ title: 'About us', path: '/about', head: ld({ '@type': 'Organization', url: '{origin}/', name: 'Crane Quay Cruises' }) }),
    '/kiosks': page({
      title: 'Kiosks',
      path: '/kiosks',
      head: ld({ '@type': 'TouristInformationCenter', url: '{origin}/kiosks/north', name: 'Kiosk at the north pier' }),
      body: '<p><a href="/kiosks/north">The kiosk in the north</a></p>',
    }),
    '/kiosks/north': page({ title: 'The kiosk in the north', path: '/kiosks/north', head: ld({ '@type': 'TouristInformationCenter', url: '{origin}/kiosks/north', name: 'Lighthouse Information' }) }),
    '/cafe': page({
      title: 'Cafe',
      path: '/cafe',
      head: ld({ '@type': 'CafeOrCoffeeShop', url: '{origin}/cafe', name: 'Cafe Crane', logo: '{origin}/img/cafe-logo.png' }),
      body: '<p><a href="/cafe/menu">Menu</a></p>',
    }),
    '/cafe/menu': page({ title: 'Menu of the cafe', path: '/cafe/menu', head: ld({ '@type': 'CafeOrCoffeeShop', url: '/cafe', name: 'CAFE  CRANE', logo: { '@type': 'ImageObject', url: '/img/cafe-logo.png' } }) }),
  },
  expect: [
    { check: 'ai.entity.url_offsite', path: '/', result: 'fail', why: 'The second block puts an Organization with the address of another site at the top level of the start page.' },
    { check: 'ai.entity.url_offsite', path: '/', match: 'mara-lindt.test', result: 'quiet', why: 'A Person is not a unit: a person\'s url often names a profile elsewhere.' },
    { check: 'ai.entity.url_offsite', path: '/', match: 'quay-holding.test', result: 'quiet', why: 'The holding is nested as parentOrganization; only entities at the top level are read.' },
    { check: 'ai.entity.inconsistent', path: '/', result: 'fail', why: 'The start page and /about describe the entity at the site\'s root (with and without the final slash, one address) under two names.' },
    { check: 'ai.entity.inconsistent', path: '/kiosks', result: 'fail', why: 'TouristInformationCenter is a LocalBusiness and so an Organization in schema.org; two pages give the kiosk two names.' },
    { check: 'ai.entity.inconsistent', path: '/cafe', result: 'quiet', why: 'The names differ in letter case and spaces only, and both logos resolve to one address, once as text and once as an ImageObject.' },
  ],
};
