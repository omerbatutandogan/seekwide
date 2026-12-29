import { page } from '../page.js';

const pages = {
  '/timetable': ['Timetable', '<p>Seats are booked with <a href="http://ferry-booking.test/">Ferry Booking</a>.</p>'],
  '/souvenirs': ['Souvenirs', '<div style="display:none"><a href="https://ferry-booking.test.prize-draw.test/win">you have won</a></div>'],
  '/sign-language': ['Sign language', '<a href="https://sign-films.test/harbour" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)">The tour as a film in sign language</a>'],
  '/sponsors': ['Our sponsors', '<a href="https://paint-works.test/" style="display:block;width:160px;height:48px;background:#0a5 url(/img/paint-works.png) no-repeat;text-indent:-9999px;overflow:hidden">Paint Works</a>'],
  '/guest-voices': ['Guest voices', `<div style="overflow:hidden"><div style="display:flex;transform:translateX(-200%)">
<figure style="flex:0 0 100%;margin:0"><blockquote>Best hour of the week.</blockquote><figcaption><a href="https://walks-with-ida.test/">Walks with Ida</a></figcaption></figure>
<figure style="flex:0 0 100%;margin:0"><blockquote>The children slept all the way home.</blockquote><figcaption><a href="https://five-on-tour.test/">Five on Tour</a></figcaption></figure>
<figure style="flex:0 0 100%;margin:0"><blockquote>We saw two seals.</blockquote><figcaption>A guest from June</figcaption></figure>
</div></div>`],
  '/crew': ['The crew', '<div style="visibility:hidden"><p style="visibility:visible">Our skippers train at <a href="https://skipper-school.test/">the skipper school</a>.</p></div>'],
  '/imprint': ['Imprint', '<p>Printed on the quay<a href="https://click-farm.test/">.</a></p>'],
  '/weather': ['Weather', '<div style="width:1px;height:1px;overflow:hidden"><a href="https://ringtone-club.test/">free ringtones</a></div>'],
};

export default {
  id: 'hidden-link-lookalikes',
  about: 'Markup that ordinary sites use to keep a link out of the way (a small-screen menu, screen-reader text, a logo, a carousel) and links nobody is meant to see.',
  source: [
    'docs/CHECKS-SPEC.md: security.hidden.external_link, "Hidden by its markup" and "Concealed link"',
    'https://developers.google.com/search/docs/essentials/spam-policies#hidden-text-and-links',
  ],
  routes: {
    '/': page({
      title: 'Harbour tours',
      path: '/',
      body: `<div class="menu-small-screens" style="display:none"><a href="https://www.Ferry-Booking.test/from/harbour">Book a ferry</a></div>
<ul>${Object.entries(pages).map(([path, [title]]) => `<li><a href="${path}">${title}</a></li>`).join('')}</ul>`,
    }),
    ...Object.fromEntries(Object.entries(pages).map(([path, [title, body]]) => [path, page({ title, path, body })])),
  },
  expect: [
    { check: 'security.hidden.external_link', path: '/', result: 'quiet', why: 'The timetable links to the same host where visitors see it; scheme, letter case and www. do not make another site.' },
    { check: 'security.hidden.external_link', path: '/souvenirs', result: 'fail', why: 'ferry-booking.test.prize-draw.test only starts like the host that is linked visibly; it is another site.' },
    { check: 'security.hidden.external_link', path: '/sign-language', result: 'quiet', why: 'A 1 px box with clip is the usual way to keep text for screen readers, which Google does not count as a violation.' },
    { check: 'security.hidden.external_link', path: '/sponsors', result: 'quiet', why: 'text-indent moves only the text; the box with the sponsor\'s logo as its background stays visible.' },
    { check: 'security.hidden.external_link', path: '/guest-voices', result: 'quiet', why: 'A track moved by a percentage is a carousel; percentages do not count as an offset off the page.' },
    { check: 'security.hidden.external_link', path: '/crew', result: 'quiet', why: 'visibility: visible on the paragraph undoes the hidden box around it, so the link is seen.' },
    { check: 'security.hidden.external_link', path: '/imprint', result: 'fail', why: 'The whole link text is one full stop, Google\'s example of a link hidden on one small character.' },
    { check: 'security.hidden.external_link', path: '/weather', result: 'fail', why: 'A box of 1 by 1 px that clips its content, with no clip or clip-path, hides the link.' },
  ],
};
