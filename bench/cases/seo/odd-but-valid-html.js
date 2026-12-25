import { page, prose } from '../page.js';

export default {
  id: 'odd-but-valid-html',
  about: 'Hand-written and minified HTML: capitals, attributes without quotes, tags left out, an attribute given twice, tags that are only in comments.',
  source: [
    'docs/CHECKS-SPEC.md: seo.meta_description.missing, seo.canonical.missing, seo.canonical.outside_head, seo.canonical.cross_host, seo.mobile.viewport_missing, seo.html.lang_missing, seo.social.og_incomplete',
    'https://html.spec.whatwg.org/multipage/syntax.html#optional-tags',
    'https://html.spec.whatwg.org/multipage/parsing.html#parse-error-duplicate-attribute',
  ],
  routes: {
    '/': page({
      title: 'Island ferry',
      path: '/',
      body: '<ul><li><a href="/timetable">Timetable</a></li><li><a href="/fares">Fares</a></li><li><a href="/piers">Piers</a></li><li><a href="/buoys">Buoys</a></li><li><a href="/knots">Knots</a></li></ul>',
    }),
    '/timetable': {
      body: `<!DOCTYPE HTML>
<HTML LANG=en>
<HEAD>
<META CHARSET=utf-8>
<META NAME=VIEWPORT CONTENT="width=device-width">
<TITLE>Ferry timetable for spring and summer</TITLE>
<META NAME=DESCRIPTION CONTENT='Departures from both piers, "winter" sailings included.'>
<LINK HREF={origin}/timetable REL=CANONICAL>
</HEAD>
<BODY BGCOLOR=#ffffff>
<H1>Ferry timetable</H1>
${prose('The ferry timetable')}
<P><A HREF=/>Start</A>
</BODY>
</HTML>`,
    },
    '/fares': {
      body: `<!doctype html><title>Ferry fares for cars, bikes and people</title><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><meta name=description content="What the crossing costs, one way and return."><meta property=og:title content="Ferry fares"><meta property=og:image:secure_url content=https://img.ferry.example/fares.jpg><link rel=canonical href={origin}/fares><h1>Ferry fares</h1>${prose('What the ferry costs')}<p><a href=/>Start</a>`,
    },
    '/piers': {
      body: `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>The two piers of the island ferry</title>
<meta name="description" content="" content="Where the two piers are and which boats leave from them.">
<link rel="canonical" href="{origin}/piers" href="https://old-ferry.example/piers">
</head>
<body><h1>The two piers</h1>${prose('Each of the two piers')}<a href="/">Start</a></body>
</html>`,
    },
    '/buoys': {
      body: `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<!-- <meta name="viewport" content="width=device-width, initial-scale=1"> -->
<meta name="HandheldFriendly" content="true">
<title>Buoys on the ferry route</title>
<meta name="description" content="What the colours of the buoys mean, from the pier to the island.">
<link rel="canonical" href="{origin}/buoys">
</head>
<body><h1>Buoys on the route</h1>${prose('A buoy on the route')}<a href="/">Start</a></body>
</html>`,
    },
    '/knots': {
      body: `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Knots the ferry crew uses</title>
<meta name="description" content="Four knots, drawn step by step by the mate of the island ferry.">
<!-- <link rel="canonical" href="{origin}/knots"> -->
</head>
<body><h1>Knots the crew uses</h1>${prose('Every knot the crew uses')}<a href="/">Start</a></body>
</html>`,
    },
  },
  expect: [
    { check: 'seo.meta_description.missing', path: '/timetable', result: 'quiet', why: 'Tag, attribute and metadata names ignore letter case, so NAME=DESCRIPTION is a meta description.' },
    { check: 'seo.canonical.outside_head', path: '/fares', result: 'quiet', why: 'The html, head and body tags may be left out; the parser opens the head before the title and closes it at the h1.' },
    { check: 'seo.social.og_incomplete', path: '/fares', result: 'quiet', why: 'og:title is given, and og:image:secure_url gives the image when no other property did.' },
    { check: 'seo.html.lang_missing', path: '/fares', result: 'fail', why: 'The page has no html tag, so nothing gives it a lang attribute.' },
    { check: 'seo.meta_description.missing', path: '/piers', result: 'fail', why: 'Of an attribute given twice the parser keeps the first, and the first content is empty.' },
    { check: 'seo.canonical.cross_host', path: '/piers', result: 'quiet', why: 'Of an attribute given twice the parser keeps the first, and the first href is on this site.' },
    { check: 'seo.mobile.viewport_missing', path: '/buoys', result: 'fail', why: 'The viewport tag is inside a comment, and HandheldFriendly is not a viewport.' },
    { check: 'seo.canonical.missing', path: '/knots', result: 'fail', why: 'The only canonical link is inside a comment, so it is not an element of the page.' },
  ],
};
