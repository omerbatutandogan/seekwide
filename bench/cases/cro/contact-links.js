import { page } from '../page.js';

const pages = {
  '/office': ['The office', '<p>Call <a href="tel:+49-30-5550-1234;ext=12">the office</a> or, from the island, <a href="tel:5550-100;phone-context=+49-30">the counter</a>.</p>'],
  '/emergency': ['In an emergency', '<p>On the water call <a href="tel:112">112</a>.</p>'],
  '/hotline': ['Hotline', '<p>Call <a href="tel:+1-800-BOATING">1 800 BOATING</a>, day and night.</p>'],
  '/pier': ['The pier', '<p>Call <a href="tel:{{ pier.phone }}">the pier master</a>.</p>'],
  '/team': ['The team', '<p>Write to <a href="mailto:mara@harbour-tours.test,jon@harbour-tours.test?subject=A%20tour">Mara and Jon</a>, or to <a href="&#109;&#97;&#105;&#108;&#116;&#111;&#58;office&#64;harbour-tours&#46;test">the office</a>.</p>'],
  '/press': ['Press', '<p>Journalists write to <a href="mailto:press[at]harbour-tours.test">the press office</a>.</p>'],
  '/tell-a-friend': ['Tell a friend', '<p><a href="mailto:?subject=Harbour%20tours&amp;body=Have%20a%20look%20at%20this">Send this page to a friend</a></p>'],
  '/questions': ['Questions', '<p><a href="mailto:?to=harbour-tours.test&amp;subject=A%20question">Ask us by email</a></p>'],
};

export default {
  id: 'contact-links',
  about: 'Phone and email links with parameters, lists, encoded characters and no address, next to links that cannot be dialled or written to.',
  source: [
    'docs/CHECKS-SPEC.md: cro.contact.link_invalid, "Contact links"',
    'https://www.rfc-editor.org/rfc/rfc3966',
    'https://www.rfc-editor.org/rfc/rfc6068',
  ],
  routes: {
    '/': page({ title: 'Harbour tours', path: '/', body: `<ul>${Object.entries(pages).map(([path, [title]]) => `<li><a href="${path}">${title}</a></li>`).join('')}</ul>` }),
    ...Object.fromEntries(Object.entries(pages).map(([path, [title, body]]) => [path, page({ title, path, body })])),
  },
  expect: [
    { check: 'cro.contact.link_invalid', path: '/office', result: 'quiet', why: 'The number ends at the first semicolon; the letters of ext and phone-context are parameters of RFC 3966.' },
    { check: 'cro.contact.link_invalid', path: '/emergency', result: 'quiet', why: 'A short code is a number that can be dialled; the rule asks for a digit, not for a length.' },
    { check: 'cro.contact.link_invalid', path: '/hotline', result: 'fail', why: 'A number that starts with + may hold no letters; RFC 3966 does not support keypad letters.' },
    { check: 'cro.contact.link_invalid', path: '/pier', result: 'fail', why: 'The template was never filled in: the number has no digit and dials nothing.' },
    { check: 'cro.contact.link_invalid', path: '/team', result: 'quiet', why: 'A mailto link may name several addresses, and character references are decoded by the HTML parser before anyone reads the link.' },
    { check: 'cro.contact.link_invalid', path: '/press', result: 'fail', why: 'The address has [at] in place of @, so there is no text on both sides of an @.' },
    { check: 'cro.contact.link_invalid', path: '/tell-a-friend', result: 'quiet', why: 'A mailto link without an address is valid (RFC 6068): the visitor picks the friend.' },
    { check: 'cro.contact.link_invalid', path: '/questions', result: 'fail', why: 'The to field names the address, and it has no @.' },
  ],
};
