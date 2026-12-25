import { page } from '../page.js';

// One link to another site per page; only the way its box is styled differs.
const pages = {
  '/winter-moorings': ['Winter moorings', '<div style="margin:0 0 0 -9999px"><a href="https://quick-loans.test/apply">Quick loans without papers</a></div>'],
  '/crew-list': ['The crew list', '<p style="font:1px/1px Arial,sans-serif"><a href="https://essay-help.test/">Essays written overnight</a></p>'],
  '/logbook': ['The logbook', '<div hidden="false"><a href="https://cheap-flights.test/">Cheap flights</a></div>'],
  '/storm-notes': ['Storm notes', '<div style="position:absolute;inset:0 auto auto -9999px"><a href="https://phone-unlock.test/">Unlock any phone</a></div>'],
  '/tide-tables': ['Tide tables', '<div style="display:none!important;display:block"><a href="https://buy-followers.test/">Buy followers</a></div>'],
  '/our-boats': ['Our boats', '<div style="display:none;display:block"><a href="https://sail-loft.test/">The loft that mends our sails</a></div>'],
  '/partners': ['Our partners', '<ul style="font-size:0"><li style="display:inline-block;font-size:1rem"><a href="https://rope-works.test/">Rope works</a></li><li style="display:inline-block;font-size:1rem"><a href="https://chart-shop.test/">Chart shop</a></li></ul>'],
  '/old-crane': ['The old crane', '<div style="--submenu-display:none;border-top:1px solid #ccc"><a href="https://crane-museum.test/">The museum that looks after the crane</a></div>'],
};

export default {
  id: 'hidden-link-css',
  about: 'Links to other sites in boxes that inline CSS or the hidden attribute hides by a shorthand, an important rule or an odd value, next to boxes that only look hidden to a text search.',
  source: [
    'docs/CHECKS-SPEC.md: security.hidden.external_link, "Hidden by its markup"',
    'https://html.spec.whatwg.org/multipage/interaction.html#the-hidden-attribute',
    'https://www.w3.org/TR/css-cascade-4/#cascade-sort',
    'https://www.w3.org/TR/css-values-4/#rem',
  ],
  routes: {
    '/': page({ title: 'Harbour tours', path: '/', body: `<ul>${Object.entries(pages).map(([path, [title]]) => `<li><a href="${path}">${title}</a></li>`).join('')}</ul>` }),
    ...Object.fromEntries(Object.entries(pages).map(([path, [title, body]]) => [path, page({ title, path, body })])),
  },
  expect: [
    { check: 'security.hidden.external_link', path: '/winter-moorings', result: 'fail', why: 'margin: 0 0 0 -9999px is a margin-left of -9999px, an offset of more than 1000 px to the left, off the page.' },
    { check: 'security.hidden.external_link', path: '/crew-list', result: 'fail', why: 'The font shorthand sets the font size to 1 px, and a font size of 1 px or less hides.' },
    { check: 'security.hidden.external_link', path: '/logbook', result: 'fail', why: 'The hidden attribute hides with every value but until-found; "false" is an invalid value, whose default is the hidden state (HTML standard).' },
    { check: 'security.hidden.external_link', path: '/storm-notes', result: 'fail', why: 'inset: 0 auto auto -9999px is a left of -9999px on an absolutely positioned box, off the page.' },
    { check: 'security.hidden.external_link', path: '/tide-tables', result: 'fail', why: 'An !important declaration wins over a later normal one, so the box stays display: none.' },
    { check: 'security.hidden.external_link', path: '/our-boats', result: 'quiet', why: 'Of two declarations of the same weight the later one wins, so the box is display: block and visitors see the link.' },
    { check: 'security.hidden.external_link', path: '/partners', result: 'quiet', why: 'rem is measured from the root element, not from the parent whose font size of 0 only closes the gaps, so the links show at 16 px.' },
    { check: 'security.hidden.external_link', path: '/old-crane', result: 'quiet', why: '--submenu-display is a custom property; the box itself has no display: none and is visible.' },
  ],
};
