import { page } from '../page.js';

const home = '<p><a href="/">Nordkai boat hire</a></p>';

export default {
  id: 'icon-link-names',
  about: 'Links without plain text: named by an svg title, by aria-labelledby or by another link, and links that only look as if they had a name.',
  source: [
    'docs/CHECKS-SPEC.md: links.anchor.empty',
    'https://www.w3.org/WAI/WCAG22/Techniques/aria/ARIA7',
    'https://www.w3.org/TR/accname-1.2/#computation-steps',
  ],
  routes: {
    '/': page({
      title: 'Nordkai boat hire',
      path: '/',
      body: `<div class="header-icons">
<a href="/search" class="header__icon"><svg viewBox="0 0 24 24" width="24" height="24" role="img"><title>Search the boats</title><path d="M10 3a7 7 0 1 0 4.4 12.4l5 5 1.4-1.4-5-5A7 7 0 0 0 10 3z"/></svg></a>
<a href="/account" target="_self"><span class="wixGuard wixui-rich-text__text">&#8203;</span></a>
<a href="/wishlist" aria-label="" title=""><i class="icon icon-heart"></i></a>
</div>
<section>
<article class="card">
<h2 id="osprey-name">Osprey, a kayak for two</h2>
<p>Stable, dry and quick to turn.</p>
<a class="stretched-link" href="/boats/osprey" aria-labelledby="osprey-name"></a>
</article>
<article class="card">
<h2>Heron, a touring canoe</h2>
<p>Room for three and a week of luggage.</p>
<a class="stretched-link" href="/boats/heron" aria-labelledby="heron-name"></a>
</article>
<a href="/gallery"><img src="/img/quay-evening.jpg" width="640" height="400" alt=""></a>
<p>There are more pictures in the <a href="{origin}/gallery#summer">gallery of the season</a>.</p>
</section>
<img src="/img/quay-plan.png" width="800" height="500" alt="Plan of the quay" usemap="#quay">
<map name="quay"><area shape="rect" coords="0,0,120,80" href="/berth-12" alt="Berth 12, for guests"></map>`,
    }),
    '/search': page({ title: 'Search the boats', path: '/search', body: home }),
    '/account': page({ title: 'Your account', path: '/account', body: home }),
    '/wishlist': page({ title: 'Boats you marked', path: '/wishlist', body: home }),
    '/boats/osprey': page({ title: 'Osprey, a kayak for two', path: '/boats/osprey', body: home }),
    '/boats/heron': page({ title: 'Heron, a touring canoe', path: '/boats/heron', body: home }),
    '/gallery': page({ title: 'Gallery of the season', path: '/gallery', body: home }),
    '/berth-12': page({ title: 'Berth 12, for guests', path: '/berth-12', body: home }),
  },
  expect: [
    { check: 'links.anchor.empty', path: '/', result: 'quiet', match: '/search', why: 'The title element inside the svg is the text of the link and its accessible name.' },
    { check: 'links.anchor.empty', path: '/', result: 'fail', match: '/account', why: 'The link holds nothing but a zero-width space, so it has no visible text and no other name.' },
    { check: 'links.anchor.empty', path: '/', result: 'fail', match: '/wishlist', why: 'The icon has no text, and an empty aria-label and an empty title name nothing.' },
    { check: 'links.anchor.empty', path: '/', result: 'fail', match: '/boats/heron', why: 'aria-labelledby points to an id that no element has, so the link has no name at all.' },
    { check: 'links.anchor.empty', path: '/', result: 'quiet', match: '/gallery', why: 'Another link on the page to the same address, written with a fragment, has descriptive text.' },
    { check: 'links.anchor.empty', path: '/', result: 'quiet', match: '/berth-12', why: 'The check reads a elements; this link is an area of an image map and its alt names it.' },
  ],
};
