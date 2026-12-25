import { page } from '../page.js';

const PATHS = ['/boats', '/hire', '/boats-2019', '/repairs', '/storage', '/lost', '/left'];

const notFound = (path) =>
  page({ status: 404, title: 'Page not found', path, canonical: null, h1: `Nothing at ${path}`, description: 'This page does not exist.' });

export default {
  id: 'duplicates-by-spelling',
  about: 'The same title and description written with entities, capitals and line breaks, and the same title on pages that cannot be in search results.',
  source: [
    'docs/CHECKS-SPEC.md: seo.title.duplicate, seo.meta_description.duplicate (indexable pages, compared lower-cased and whitespace-collapsed)',
    'https://developers.google.com/search/docs/appearance/title-link',
  ],
  routes: {
    '/': page({ title: 'Quayside rentals', path: '/', body: `<ul>${PATHS.map((path) => `<li><a href="${path}">Go to ${path.slice(1)}</a></li>`).join('')}</ul>` }),
    '/boats': page({
      title: 'Boats &amp; bikes for hire &#8211; Quayside',
      path: '/boats',
      h1: 'Boats and bikes',
      description: 'Rowing boats by the hour, bikes by the day.',
    }),
    '/hire': page({
      title: '\n  BOATS & BIKES\n  FOR HIRE – QUAYSIDE\n',
      path: '/hire',
      h1: 'Hire desk',
      description: 'Where the hire desk is and what to bring along.',
      body: '<p>The desk is the green hut next to the crane. Ring the bell if nobody is there.</p>',
    }),
    '/boats-2019': page({
      title: 'Boats &amp; bikes for hire &#8211; Quayside',
      path: '/boats-2019',
      h1: 'Boats and bikes in 2019',
      description: 'Prices of the year 2019, kept for the record.',
      head: '<meta name="robots" content="noindex, follow">',
    }),
    '/repairs': page({ title: 'Repairs while you wait', path: '/repairs', description: 'Open daily, April to October. Bring a deposit &amp; an ID &ndash; that&#39;s all.' }),
    '/storage': page({ title: 'Winter storage for boats', path: '/storage', description: "open daily, April to October.\n    Bring a deposit & an ID – that's all." }),
    '/lost': notFound('/lost'),
    '/left': notFound('/left'),
  },
  expect: [
    { check: 'seo.title.duplicate', path: '/hire', result: 'fail', why: '/boats has the same title once entities are decoded, letter case is ignored and white space collapses.' },
    { check: 'seo.title.duplicate', path: '/boats-2019', result: 'quiet', why: 'The page is noindex, and only indexable pages are compared.' },
    { check: 'seo.meta_description.duplicate', path: '/storage', result: 'fail', why: '/repairs has the same description apart from entities, one capital and a line break.' },
    { check: 'seo.title.duplicate', path: '/lost', result: 'quiet', why: 'Both pages with this title answer 404, so neither is an indexable page.' },
  ],
};
