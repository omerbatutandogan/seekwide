import { page } from '../page.js';

export default {
  id: 'title-width',
  about: 'Long and short as readers see it: narrow and wide letters, line breaks from a template, and entities that stand for one character.',
  source: [
    'docs/CHECKS-SPEC.md: seo.title.too_long (580 px in Arial at 20 px), seo.title.too_short, seo.meta_description.too_long',
    'https://developers.google.com/search/docs/appearance/title-link',
    'https://html.spec.whatwg.org/multipage/dom.html#document.title (strips and collapses white space)',
  ],
  routes: {
    '/': page({
      title: 'Chandlery on the quay',
      path: '/',
      body: '<ul><li><a href="/fittings">Fittings</a></li><li><a href="/ropes">Ropes</a></li><li><a href="/shoes">Shoes</a></li><li><a href="/returns">Returns</a></li><li><a href="/boots">Boots</a></li></ul>',
    }),
    '/fittings': page({
      title: 'Fittings for little tillers: fillets, latches, lids &amp; split rills',
      path: '/fittings',
      h1: 'Fittings',
      description: 'Small parts for small boats, in brass and in steel.',
    }),
    '/ropes': page({
      title: 'MOORING ROPES, WARPS AND DOCK LINES MADE TO MEASURE',
      path: '/ropes',
      h1: 'Ropes made to measure',
      description: 'Tell us the length, we splice the ends.',
    }),
    '/shoes': page({
      title: `
        Linen deck shoes
        in sea blue


          &ndash; Chandlery on the quay
      `,
      path: '/shoes',
      h1: 'Linen deck shoes',
      description: 'Light shoes with a white sole, sizes 36 to 47.',
    }),
    '/returns': page({ title: 'R&uuml;ckgabe', path: '/returns', h1: 'Returns from Germany', description: 'How to send something back to us from Germany.' }),
    '/boots': page({
      title: 'Boots from our own workshop',
      path: '/boots',
      description:
        'Men&#8217;s &amp; women&#8217;s &#8220;Shoreline&#8221; boots &#8211; sizes 36&#8211;47 &#8211; in &#8220;fog&#8221;, &#8220;tar&#8221; &amp; &#8220;sand&#8221;; soles &amp; laces from the harbour&#8217;s own workshop.',
    }),
  },
  expect: [
    { check: 'seo.title.too_long', path: '/fittings', result: 'quiet', why: 'The title has 65 characters, but mostly narrow ones: about 455 px, well under 580.' },
    { check: 'seo.title.too_long', path: '/ropes', result: 'fail', why: 'The title has only 51 characters, but capitals are wide: about 633 px, over 580.' },
    { check: 'seo.title.too_long', path: '/shoes', result: 'quiet', why: 'The line breaks and indents of the template collapse to single spaces; what is left is about 480 px wide.' },
    { check: 'seo.title.too_short', path: '/returns', result: 'fail', why: 'The title reads Rückgabe: 8 characters, since &uuml; stands for one.' },
    { check: 'seo.meta_description.too_long', path: '/boots', result: 'quiet', why: 'Each entity stands for one character, so the description has fewer than 160.' },
  ],
};
