import { page, prose } from '../page.js';

/** A page whose head is complete; `head` and `body` are the point of the case. */
const shell = ({ path, title, head = '', body }) => ({
  body: `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${title} of the harbour tours, kept up to date by the office.">
<link rel="canonical" href="{origin}${path}">
${head}
</head>
<body>
${body}
</body>
</html>`,
});

const ticketText = 'Season tickets are valid from April to October on every boat of the harbour. They cost ninety euros for adults and forty for children, and they can be passed on within a family. Lost tickets are replaced once a year at the counter, and the money for unused months is not returned. Dogs, bicycles and prams travel with them free of charge, and guests of ticket holders pay half on Sundays.';

export default {
  id: 'script-only',
  about: 'Application shells as three build tools write them, next to a short page, a page of photos and a server-rendered page with an empty widget.',
  source: [
    'docs/CHECKS-SPEC.md: ai.content.script_only, ai.entity.missing',
    'https://www.bing.com/webmasters/help/webmaster-guidelines-30fba23a',
  ],
  routes: {
    '/': page({
      title: 'Harbour tours',
      path: '/',
      head: '<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite","name":"Harbour tours","url":"{origin}/","publisher":{"@type":"Organization","name":"Harbour Tours Ltd","url":"{origin}/"}}</script>',
      body: `<ul>
<li><a href="/route-planner">Route planner</a></li>
<li><a href="/season-tickets">Season tickets</a></li>
<li><a href="/berth-map">Berth map</a></li>
<li><a href="/office-hours">Office hours</a></li>
<li><a href="/photos">Photos</a></li>
<li><a href="/news">News</a></li>
</ul>`,
    }),
    '/route-planner': shell({
      path: '/route-planner',
      title: 'Route planner',
      head: '<script type="module" crossorigin src="/assets/index-4f1c9a27.js"></script>\n<link rel="stylesheet" crossorigin href="/assets/index-b80d31c2.css">',
      body: '<div id="root"></div>',
    }),
    '/season-tickets': shell({
      path: '/season-tickets',
      title: 'Season tickets',
      body: `<div id="__next"></div>
<script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"heading":"Season tickets","text":"${ticketText}"}},"page":"/season-tickets"}</script>
<script src="/_next/static/chunks/main.js" defer></script>`,
    }),
    '/berth-map': shell({
      path: '/berth-map',
      title: 'Berth map',
      body: `<div id="app">
  <!-- the map is drawn here -->
</div>
<script src="/js/berth-map.js"></script>`,
    }),
    '/office-hours': shell({
      path: '/office-hours',
      title: 'Office hours',
      body: '<h1>Office hours</h1><p>We are at the quay from nine to five, on Sundays from eleven to three.</p><p><a href="/">Home</a></p><script src="/js/open-now.js"></script>',
    }),
    '/photos': shell({
      path: '/photos',
      title: 'Photos',
      body: '<img src="/img/quay.jpg" alt="The quay at sunrise" width="800" height="533"><img src="/img/crane.jpg" alt="The old crane" width="800" height="533"><img src="/img/seals.jpg" alt="Two seals on a buoy" width="800" height="533"><script src="/js/lightbox.js"></script>',
    }),
    '/news': shell({
      path: '/news',
      title: 'News',
      body: `<main><h1>News</h1>${prose('The harbour paper')}</main>
<div id="app"></div>
<script src="/js/chat.js"></script>`,
    }),
  },
  expect: [
    { check: 'ai.content.script_only', path: '/season-tickets', result: 'fail', why: 'The text stands only in a JSON script, which no visitor sees; the mount element #__next is empty.' },
    { check: 'ai.content.script_only', path: '/berth-map', result: 'fail', why: 'White space and a comment leave the mount element #app empty, and the page has no other content.' },
    { check: 'ai.content.script_only', path: '/office-hours', result: 'quiet', why: 'A short page has few words but serves them in the HTML, and it has no empty mount element.' },
    { check: 'ai.content.script_only', path: '/photos', result: 'quiet', why: 'The page has images in the served HTML and no text; its content is not a script\'s.' },
    { check: 'ai.content.script_only', path: '/news', result: 'quiet', why: 'The served HTML has over 50 words; the empty #app belongs to a widget.' },
    { check: 'ai.entity.missing', path: '/', result: 'fail', why: 'The only Organization is nested as the publisher of a WebSite, which is not read as the site saying who is behind it; no page has one at the top level.' },
  ],
};
