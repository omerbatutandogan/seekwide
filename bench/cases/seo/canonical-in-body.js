import { page, prose } from '../page.js';

/** A page whose head is written out, because the order inside it is the point. */
const html = ({ title, head, body = '' }) => ({
  body: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
${head}
</head>
<body>
<h1>${title}</h1>
${prose(title)}
${body}
<a href="/">Start</a>
</body>
</html>`,
});

/** What the App Router of Next.js sends: the data of the page as inline scripts. */
const FLIGHT = String.raw`<script>(self.__next_f=self.__next_f||[]).push([0])</script><script>self.__next_f.push([1,"1:\"$Sreact.fragment\"\n2:I[5244,[],\"\"]\n3:I[3866,[],\"\"]\n"])</script><script>self.__next_f.push([1,"0:{\"P\":null,\"b\":\"k1\",\"p\":\"\",\"c\":[\"\",\"rooms\"],\"i\":false}\n"])</script>`;

const metadata = (title, path) =>
  `<title>${title}</title><meta name="description" content="${title}: size, view and price of each one, and how to book."/><link rel="canonical" href="{origin}${path}"/>`;

export default {
  id: 'canonical-in-body',
  about: 'A head that ends early because of a stray element or character, a head full of things it may hold, canonical links that are only text, and metadata that Next.js streams into the body.',
  source: [
    'docs/CHECKS-SPEC.md: seo.canonical.outside_head, seo.canonical.missing, seo.canonical.multiple, seo.canonical.streamed_in_body',
    'https://developers.google.com/search/docs/crawling-indexing/valid-page-metadata',
    'https://html.spec.whatwg.org/multipage/parsing.html#parsing-main-inhead',
  ],
  routes: {
    '/': page({
      title: 'Lighthouse studios',
      path: '/',
      body: '<ul><li><a href="/studio">Studio</a></li><li><a href="/loft">Loft</a></li><li><a href="/attic">Attic</a></li><li><a href="/workshop">Workshop</a></li><li><a href="/rooms">Rooms</a></li><li><a href="/offers">Offers</a></li></ul>',
    }),
    '/studio': html({
      title: 'The studio under the lamp',
      head: `<div id="preloader"><span></span></div>
<meta name="description" content="A bright studio for eight people, with an easel each.">
<link rel="canonical" href="{origin}/studio">`,
    }),
    '/loft': html({
      title: 'The loft with a sea view',
      head: `<meta name="description" content="The loft: two rooms, one kitchen and the best view of the bay.">
<link rel="stylesheet" href="https://cdn.example/loft.css">>
<link rel="canonical" href="{origin}/loft">`,
    }),
    '/attic': html({
      title: 'The attic for quiet work',
      head: `<!-- <div class="banner">Closed in March</div> -->
<script>document.documentElement.className += ' js'; var card = '<div class="card"></div>';</script>
<style>.hero > div { color: #123 }</style>
<noscript><style>.js-only { display: none }</style><link rel="stylesheet" href="https://cdn.example/no-js.css"></noscript>
<template id="card"><div class="card"><h2></h2><p></p></div></template>
<meta name="description" content="A quiet attic with one desk, one lamp and no telephone.">
<link rel="canonical" href="{origin}/attic">`,
    }),
    '/workshop': html({
      title: 'Workshop: write your first web page',
      head: `<meta name="description" content="One evening, one laptop, one page that works at the end.">
<link rel="canonical" href="{origin}/workshop">`,
      body: `<!-- <link rel="canonical" href="https://old-lighthouse.example/workshop"> -->
<p>Exercise three: finish this tag.</p>
<textarea rows="3" cols="60"><link rel="canonical" href="https://www.your-site.example/page"></textarea>`,
    }),
    '/rooms': {
      body: `<!DOCTYPE html><html lang="en"><head><meta charSet="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/></head><body><div hidden=""><!--$?--><template id="B:0"></template><!--/$--></div><main><h1>Rooms in the keeper's house</h1>${prose("The keeper's house")}<a href="/">Start</a></main>${FLIGHT}${metadata("Rooms in the keeper's house", '/rooms')}<div hidden id="S:0"></div></body></html>`,
    },
    '/offers': {
      body: `<!DOCTYPE html><html lang="en"><head><meta charSet="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>${metadata('Offers for a week by the light', '/offers')}</head><body><main><h1>Offers for a week by the light</h1>${prose('A week by the light')}<a href="/">Start</a></main>${FLIGHT}</body></html>`,
    },
  },
  expect: [
    { check: 'seo.canonical.outside_head', path: '/studio', result: 'fail', why: 'A div is no head element: it ends the head, and the canonical link after it is parsed into the body.' },
    { check: 'seo.canonical.missing', path: '/studio', result: 'fail', why: 'Google accepts a canonical link only in the head, and this page has none there.' },
    { check: 'seo.canonical.outside_head', path: '/loft', result: 'fail', why: 'The second > after the stylesheet is text, which the head cannot hold: it opens the body before the canonical link.' },
    { check: 'seo.canonical.outside_head', path: '/attic', result: 'quiet', why: 'script, style, noscript with a style and a link, template and comments may all stand in the head; the div is only the content of a template.' },
    { check: 'seo.canonical.multiple', path: '/workshop', result: 'quiet', why: 'The other two canonical links are text in a textarea and a comment, not elements.' },
    { check: 'seo.canonical.streamed_in_body', path: '/rooms', result: 'fail', why: 'A Next.js page (self.__next_f scripts) sent its canonical link in the body together with the title.' },
    { check: 'seo.canonical.outside_head', path: '/rooms', result: 'quiet', why: 'The only canonical link in the body is a streamed one, which has a check of its own.' },
    { check: 'seo.canonical.streamed_in_body', path: '/offers', result: 'quiet', why: 'This Next.js page sent its canonical link in the head.' },
  ],
};
