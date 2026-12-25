import { page } from '../page.js';

const home = '<p><a href="/">Nordkai harbour office</a></p>';

export default {
  id: 'nofollow-values',
  about: 'Internal links whose rel holds nofollow among other values, in odd case, misspelt, on one copy of a link only, or on a paid link.',
  source: [
    'docs/CHECKS-SPEC.md: links.internal.nofollow',
    'https://developers.google.com/search/docs/crawling-indexing/qualify-outbound-links',
  ],
  routes: {
    '/': page({
      title: 'Nordkai harbour office',
      path: '/',
      body: `<ul>
<li><a href="/harbour-dues" target="_blank" rel="noopener,nofollow">Harbour dues for visiting boats</a></li>
<li><a href="/moorings" rel="external NoFollow">Moorings by the month</a></li>
<li><a href="/pilots" rel="no-follow">Pilots and tug boats</a></li>
<li><a href="/go/boat-cover" rel="sponsored nofollow">Boat cover from our insurance partner</a></li>
</ul>
<div class="card">
<a href="/winter-storage" rel="nofollow"><img src="/img/stands.jpg" width="640" height="400" alt="Boats on stands in the shed"></a>
<p>From October on, <a href="{origin}/winter-storage#form" rel="nofollow">ask for a place in the winter shed</a>.</p>
</div>
<p>Read the <a href="{origin}/terms#refunds">rules on refunds</a> before you book.</p>
<p class="legal"><a href="/terms" rel="nofollow">Terms</a></p>`,
    }),
    '/harbour-dues': page({ title: 'Harbour dues for visiting boats', path: '/harbour-dues', body: home }),
    '/moorings': page({ title: 'Moorings by the month', path: '/moorings', body: home }),
    '/pilots': page({ title: 'Pilots and tug boats', path: '/pilots', body: home }),
    '/winter-storage': page({ title: 'The winter shed', path: '/winter-storage', body: home }),
    '/terms': page({ title: 'Terms of the harbour office', path: '/terms', body: home }),
    '/go/boat-cover': { status: 302, headers: { location: 'https://www.quaycover.example/boats?partner=nordkai' } },
  },
  expect: [
    { check: 'links.internal.nofollow', path: '/', result: 'fail', match: '/harbour-dues', why: 'Google reads several rel values "as a space- or comma-separated list", so noopener,nofollow holds nofollow.' },
    { check: 'links.internal.nofollow', path: '/', result: 'fail', match: '/moorings', why: 'rel values are compared without regard to case, so NoFollow is nofollow.' },
    { check: 'links.internal.nofollow', path: '/', result: 'fail', match: '/winter-storage', why: 'Both links on the page to this address, one relative and one absolute with a fragment, carry nofollow.' },
    { check: 'links.internal.nofollow', path: '/', result: 'quiet', match: '/pilots', why: 'no-follow is not the value nofollow; the link is an ordinary one.' },
    { check: 'links.internal.nofollow', path: '/', result: 'quiet', match: '/terms', why: 'Another link on the page to the same address has no nofollow, so the page is not withheld.' },
    { check: 'links.internal.nofollow', path: '/', result: 'quiet', match: '/go/boat-cover', why: 'The address redirects to an advertiser on another site, so it is no page of this site, and Google asks for sponsored or nofollow on paid links.' },
  ],
};
