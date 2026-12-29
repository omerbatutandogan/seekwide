import { page, prose } from '../page.js';

const PATHS = ['/gallery', '/studio', '/shop', '/about', '/team', '/faq', '/guide'];

/** @param {{path: string, topic: string, titles: string, body: string}} options `titles`: the title markup of the head as it is */
const html = ({ path, topic, titles, body }) => ({
  body: `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${titles}
<meta name="description" content="${topic}: what there is to see, when, and for how much.">
<link rel="canonical" href="{origin}${path}">
</head>
<body>
${body}
${prose(topic)}
<p><a href="/">Start</a></p>
</body>
</html>`,
});

export default {
  id: 'titles-and-headings',
  about: 'Title elements inside SVG icons and templates, an empty title before the real one, empty headings, a heading in a comment, headings that go back up.',
  source: [
    'docs/CHECKS-SPEC.md: seo.title.missing, seo.title.multiple, seo.h1.missing, seo.h1.multiple, seo.headings.skipped_level',
    'https://html.spec.whatwg.org/multipage/semantics.html#the-title-element',
    'https://html.spec.whatwg.org/multipage/scripting.html#the-template-element',
    'https://www.w3.org/WAI/tutorials/page-structure/headings/',
  ],
  routes: {
    '/': page({ title: 'Boathouse museum', path: '/', body: `<ul>${PATHS.map((path) => `<li><a href="${path}">Museum ${path.slice(1)}</a></li>`).join('')}</ul>` }),
    '/gallery': html({
      path: '/gallery',
      topic: 'The boat gallery',
      titles: '<title>The boat gallery on the first floor</title>',
      body: `<svg aria-hidden="true" style="display:none"><symbol id="menu" viewBox="0 0 24 24"><title>Menu</title><path d="M0 4h24M0 12h24"/></symbol><symbol id="cart" viewBox="0 0 24 24"><title>Basket</title><path d="M4 4h16l-2 12H6z"/></symbol></svg>
<h1>The boat gallery</h1>
<svg role="img" viewBox="0 0 80 40"><title>Floor plan of the first floor</title><path d="M0 0h80v40H0z"/></svg>
<template id="print-view"><title>Print view</title><p class="print-text"></p></template>`,
    }),
    '/studio': html({
      path: '/studio',
      topic: 'The model studio',
      titles: '<!-- title is set by the theme -->',
      body: '<svg role="img" viewBox="0 0 24 24"><title>Museum logo</title><path d="M0 12h24"/></svg>\n<h1>The model studio</h1>',
    }),
    '/shop': html({
      path: '/shop',
      topic: 'The museum shop',
      titles: '<title></title>\n<title>Museum shop: kits, prints and books</title>',
      body: '<h1>The museum shop</h1>',
    }),
    '/about': html({
      path: '/about',
      topic: 'The history of the boathouse',
      titles: '<title>About the boathouse and its history</title>',
      body: '<h1 class="ornament"></h1>\n<h1>About the boathouse</h1>',
    }),
    '/team': html({
      path: '/team',
      topic: 'The team of the boathouse',
      titles: '<title>The people who run the boathouse</title>',
      body: '<h1><!-- page heading --></h1>\n<h2>Who does what</h2>',
    }),
    '/faq': html({
      path: '/faq',
      topic: 'A visit with children',
      titles: '<title>Questions before a visit with children</title>',
      body: '<h1>Questions before a visit</h1>\n<h2>With children</h2>\n<!-- <h3>Prams and buggies</h3> -->\n<h4>May they touch the boats?</h4>',
    }),
    '/guide': html({
      path: '/guide',
      topic: 'The printed guide',
      titles: '<title>The printed guide to the collection</title>',
      body: `<header><h3>Open today until five</h3></header>
<h1>The printed guide</h1>
<h2>Ground floor</h2>
<h3>Rowing boats</h3>
<h4>From the lake</h4>
<h2>First floor</h2>`,
    }),
  },
  expect: [
    { check: 'seo.title.multiple', path: '/gallery', result: 'quiet', why: 'The other title elements belong to SVG drawings or are the inert content of a template; the page has one title of its own.' },
    { check: 'seo.title.missing', path: '/studio', result: 'fail', why: 'The only title element is the one of an SVG drawing, which names the drawing and not the page.' },
    { check: 'seo.title.multiple', path: '/shop', result: 'fail', why: 'The HTML standard allows one title element per document, and this head has two, one of them empty.' },
    { check: 'seo.title.missing', path: '/shop', result: 'quiet', why: 'The second title has text.' },
    { check: 'seo.h1.multiple', path: '/about', result: 'quiet', why: 'Only one of the two h1 elements has text.' },
    { check: 'seo.h1.missing', path: '/team', result: 'fail', why: 'The only h1 holds a comment and no text.' },
    { check: 'seo.headings.skipped_level', path: '/faq', result: 'fail', why: 'The h3 is commented out, so an h4 comes right after an h2.' },
    { check: 'seo.headings.skipped_level', path: '/guide', result: 'quiet', why: 'No heading is more than one level deeper than the one before it; the first has none before it, and going back up is no skip.' },
  ],
};
