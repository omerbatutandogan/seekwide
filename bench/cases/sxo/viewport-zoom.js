import { page, prose } from '../page.js';

/** A page with its own viewport element. */
const phone = ({ title, path, viewport, head = '' }) => ({
  headers: { 'content-type': 'text/html; charset=utf-8' },
  body: `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
${viewport}
<title>${title}</title>
<meta name="description" content="What to know about ${title}, with times, prices and the people who run it.">
<link rel="canonical" href="{origin}${path}">
${head}
</head>
<body>
<main>
<h1>${title}</h1>
${prose(title)}
<p><a href="/">Tarnvik harbour bus</a></p>
</main>
</body>
</html>`,
});

export default {
  id: 'viewport-zoom',
  about: 'Viewport elements that stop visitors from enlarging the text, written in old and new ways, next to values that allow it.',
  source: [
    'docs/CHECKS-SPEC.md: sxo.mobile.zoom_disabled',
    'https://dequeuniversity.com/rules/axe/4.10/meta-viewport',
    'https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html',
  ],
  routes: {
    '/': page({
      title: 'Tarnvik harbour bus',
      path: '/',
      body: `<ul>
<li><a href="/stops">Stops of the bus</a></li>
<li><a href="/night">The night line</a></li>
<li><a href="/driver">For our drivers</a></li>
<li><a href="/map">Map of the line</a></li>
<li><a href="/tickets">Tickets and passes</a></li>
<li><a href="/plan">Plan of the depot</a></li>
</ul>`,
    }),
    '/stops': phone({
      title: 'Stops of the bus',
      path: '/stops',
      viewport: '<META NAME="Viewport" CONTENT="width=device-width; initial-scale=1.0; maximum-scale=5.0; User-Scalable=0;">',
    }),
    '/night': phone({
      title: 'The night line',
      path: '/night',
      viewport: '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1.5, user-scalable=yes">',
    }),
    '/driver': phone({
      title: 'For our drivers',
      path: '/driver',
      viewport: '<meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no">',
      head: '<meta name="robots" content="noindex">',
    }),
    '/map': phone({
      title: 'Map of the line',
      path: '/map',
      viewport: '<meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=10">',
    }),
    '/tickets': phone({
      title: 'Tickets and passes',
      path: '/tickets',
      viewport: '<meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=1">',
    }),
    '/plan': phone({
      title: 'Plan of the depot',
      path: '/plan',
      viewport: '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=2.0">',
    }),
  },
  expect: [
    { check: 'sxo.mobile.zoom_disabled', path: '/stops', result: 'fail', why: 'user-scalable is 0; the values may be split by semicolons and the names written in any case.' },
    { check: 'sxo.mobile.zoom_disabled', path: '/night', result: 'fail', why: 'maximum-scale=1.5 is below 2, so the text cannot grow to 200 percent although user-scalable says yes.' },
    { check: 'sxo.mobile.zoom_disabled', path: '/driver', result: 'fail', why: 'Every html page with a viewport is read, a noindex page too: its readers need to zoom like any others.' },
    { check: 'sxo.mobile.zoom_disabled', path: '/map', result: 'quiet', why: 'maximum-scale is ten, not one, and minimum-scale=1 does not stop anyone from enlarging.' },
    { check: 'sxo.mobile.zoom_disabled', path: '/tickets', result: 'quiet', why: 'user-scalable=1 is the number for yes.' },
    { check: 'sxo.mobile.zoom_disabled', path: '/plan', result: 'quiet', why: 'maximum-scale=2.0 allows 200 percent; only a value below 2 fails.' },
  ],
};
