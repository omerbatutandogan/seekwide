import { page } from '../page.js';

const home = '<p><a href="/">Tarnvik ferries</a></p>';
const signIn = page({ title: 'Sign in to your bookings', path: '/Account/Login', body: home });
const tickets = page({ title: 'Sign in to buy a season ticket', path: '/login', body: home });

export default {
  id: 'redirect-reasons',
  about: 'Links that go through a redirect: to a sign-on page that sends the visitor back, to a sign-on service, and to pages that moved.',
  source: [
    'docs/CHECKS-SPEC.md: links.internal.redirect, links.internal.broken',
    'docs/checks.md: links.internal.redirect ("a page carrying the link\'s own address (a login page that sends the visitor back), is not counted")',
  ],
  routes: {
    '/': page({
      title: 'Tarnvik ferries',
      path: '/',
      body: `<nav aria-label="Main">
<a href="/timetable">Timetable for the island line</a>
<a href="/Account/Bookings">Your bookings</a>
<a href="/crew">Crew portal</a>
<a href="/season-tickets">Season tickets</a>
<a href="/forum">Passenger forum</a>
</nav>`,
    }),
    '/timetable': { status: 301, headers: { location: '/timetable/' } },
    '/timetable/': page({ title: 'Timetable for the island line', path: '/timetable/', body: home }),
    '/Account/Bookings': { status: 302, headers: { location: '/Account/Login?ReturnUrl=%2FAccount%2FBookings' } },
    '/Account/Login': signIn,
    '/Account/Login?ReturnUrl=%2FAccount%2FBookings': signIn,
    '/crew': {
      status: 302,
      headers: { location: 'https://signin.tarnvik.example/oauth2/v2.0/authorize?client_id=7c1d&response_type=code&scope=openid&state=k31' },
    },
    '/season-tickets': { status: 301, headers: { location: '/season-tickets/' } },
    '/season-tickets/': { status: 302, headers: { location: '/login?next=%2Fseason-tickets%2F' } },
    '/login': tickets,
    '/login?next=%2Fseason-tickets%2F': tickets,
    '/forum': { status: 302, headers: { location: 'https://forum.tarnvik.example/' } },
  },
  expect: [
    { check: 'links.internal.redirect', path: '/', result: 'fail', match: '/timetable', why: 'A permanent redirect that only adds the final slash: the link should name /timetable/ itself.' },
    { check: 'links.internal.redirect', path: '/', result: 'quiet', match: '/Account/Bookings', why: 'A temporary redirect to a login page whose return parameter (ReturnUrl) holds the address of the link; the link is the right one.' },
    { check: 'links.internal.redirect', path: '/', result: 'quiet', match: '/crew', why: 'A temporary redirect that leaves the site and ends at an OAuth 2 authorization page, which is a sign-on page.' },
    { check: 'links.internal.redirect', path: '/', result: 'fail', match: '/season-tickets', why: 'The chain has a permanent hop to /season-tickets/ before the login, so the link names an address that has moved.' },
    { check: 'links.internal.redirect', path: '/', result: 'fail', match: '/forum', why: 'The redirect leaves the site and its end is no sign-on page, so the link should name the forum\'s own address.' },
    { check: 'links.internal.broken', path: '/', result: 'quiet', match: '/crew', why: 'A target that redirects off the site is not a unit: the crawl does not read other sites, so nothing says it is broken.' },
  ],
};
