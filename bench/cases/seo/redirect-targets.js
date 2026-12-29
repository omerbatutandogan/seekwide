import { page } from '../page.js';

const PATHS = ['/visit', '/hours', '/boats', '/season', '/tickets', '/members', '/brochure', '/gallery'];

export default {
  id: 'redirect-targets',
  about: 'Where redirects lead: to a place inside a page, through a second redirect, to a page that is gone, to another site, in a circle, to a PDF; and a page that looks fine and answers 500.',
  source: [
    'docs/CHECKS-SPEC.md: seo.redirect.chain, seo.redirect.broken, seo.http.server_error',
    'https://developers.google.com/crawling/docs/troubleshooting/http-status-codes',
    'https://www.rfc-editor.org/rfc/rfc9110#section-10.2.2 (Location may be relative and may have a fragment)',
  ],
  routes: {
    '/': page({ title: 'Visit the old harbour', path: '/', body: `<ul>${PATHS.map((path) => `<li><a href="${path}">Harbour: ${path.slice(1)}</a></li>`).join('')}</ul>` }),
    '/visit': page({ title: 'Plan your visit', path: '/visit', body: '<h2 id="hours">Opening hours</h2><p>Daily from nine to five.</p>' }),
    '/hours': { status: 301, headers: { location: '/visit#hours' }, body: '' },
    '/boats': { status: 301, headers: { location: '/boats/' }, body: '' },
    '/boats/': { status: 301, headers: { location: '../fleet/' }, body: '' },
    '/fleet/': page({ title: 'The fleet in the harbour', path: '/fleet/' }),
    '/season': { status: 302, headers: { location: '{origin}/season-2025' }, body: '' },
    '/season-2025': page({ status: 410, title: 'The season of 2025 is over', path: '/season-2025' }),
    '/tickets': { status: 302, headers: { location: 'https://tickets.example/old-harbour' }, body: '' },
    '/members': { status: 302, headers: { location: '/members/' }, body: '' },
    '/members/': { status: 302, headers: { location: '/members' }, body: '' },
    '/brochure': { status: 307, headers: { location: '/files/brochure.pdf' }, body: '' },
    '/files/brochure.pdf': { headers: { 'content-type': 'application/pdf' }, body: '%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n' },
    '/gallery': page({ status: 500, title: 'Pictures of the harbour', path: '/gallery' }),
  },
  expect: [
    { check: 'seo.redirect.broken', path: '/hours', result: 'quiet', why: 'The part after # is not sent to the server; /visit answers 200.' },
    { check: 'seo.redirect.chain', path: '/hours', result: 'quiet', why: 'One hop leads to the page; the part after # is no further address.' },
    { check: 'seo.redirect.chain', path: '/boats', result: 'fail', why: '/boats leads to /boats/, which leads to /fleet/: two hops.' },
    { check: 'seo.redirect.broken', path: '/season', result: 'fail', why: 'The redirect ends on a page that answers 410.' },
    { check: 'seo.redirect.broken', path: '/tickets', result: 'quiet', why: 'The redirect leaves the site, and such redirects are not counted.' },
    { check: 'seo.redirect.broken', path: '/members', result: 'fail', why: '/members and /members/ redirect to each other without end.' },
    { check: 'seo.redirect.broken', path: '/brochure', result: 'quiet', why: 'The redirect leads to a PDF that answers 200; its target need not be a page.' },
    { check: 'seo.http.server_error', path: '/gallery', result: 'fail', why: 'The page has its full text but answers 500.' },
  ],
};
