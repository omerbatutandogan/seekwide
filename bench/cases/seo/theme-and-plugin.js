import { page, prose } from '../page.js';

const PATHS = ['/coats', '/dresses', '/gloves', '/scarves', '/hats', '/shawls', '/belts', '/events'];

/** A page of a site whose theme and whose SEO plugin both write head tags. */
const html = ({ title, theme, plugin }) => ({
  body: `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${theme}
<title>${title}</title>
<!-- This page is optimised by the Lantern SEO plugin -->
${plugin}
<!-- / Lantern SEO plugin -->
<link rel="alternate" type="application/rss+xml" title="Tidemark &raquo; Feed" href="{origin}/feed/">
</head>
<body>
<h1>${title}</h1>
${prose(title)}
<p><a href="/">Tidemark clothing</a></p>
</body>
</html>`,
});
const description = (text) => `<meta name="description" content="${text}">`;
const canonical = (path) => `<link rel="canonical" href="{origin}${path}">`;

export default {
  id: 'theme-and-plugin',
  about: 'A theme and an SEO plugin write the same kinds of tags: canonical links with hreflang and media, two addresses that differ in the last slash, two descriptions, image properties without an image.',
  source: [
    'docs/CHECKS-SPEC.md: seo.canonical.missing, .multiple, .cross_host, seo.meta_description.multiple, seo.social.og_incomplete',
    'https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls ("rel="canonical" annotations with hreflang, lang, media, and type attributes are not used for canonicalization")',
    'https://html.spec.whatwg.org/multipage/semantics.html#meta-description',
    'https://ogp.me/#structured',
  ],
  routes: {
    '/': page({ title: 'Tidemark clothing for the coast', path: '/', body: `<ul>${PATHS.map((path) => `<li><a href="${path}">Shop ${path.slice(1)}</a></li>`).join('')}</ul>` }),
    '/coats': html({
      title: 'Rain coats for grown-ups',
      theme: '<link rel="canonical" hreflang="en" href="{origin}/coats">',
      plugin: description('Rain coats in yellow and navy, with a hood that stays on.'),
    }),
    '/dresses': html({
      title: 'Summer dresses',
      theme: '<link rel="canonical" media="only screen and (max-width: 640px)" href="{origin}/m/dresses">',
      plugin: `${description('Light dresses of linen and cotton, cut and sewn next door.')}\n${canonical('/dresses')}`,
    }),
    '/gloves': html({
      title: 'Fishing gloves',
      theme: canonical('/gloves/'),
      plugin: `${description('Gloves that keep a grip on wet rope.')}\n${canonical('/gloves')}`,
    }),
    '/scarves': html({
      title: 'Scarves and shawls',
      theme: description('Scarves of lambswool, knitted on the island.'),
      plugin: `${description('Scarves of lambswool, knitted on the island.')}\n${canonical('/scarves')}`,
    }),
    '/hats': html({
      title: 'Wool hats and caps',
      theme: '<meta itemprop="description" content="Hats and caps of thick wool.">',
      plugin: `${description('Hats and caps of thick wool, in four sizes.')}\n${canonical('/hats')}
<meta property="og:description" content="Hats and caps of thick wool.">
<meta name="twitter:description" content="Hats and caps of thick wool.">`,
    }),
    '/shawls': html({
      title: 'Shawls for windy decks',
      theme: '<meta property="og:title" content="Shawls for windy decks">\n<meta property="og:image" content="">',
      plugin: `${description('Large shawls that double as a blanket.')}\n${canonical('/shawls')}
<meta property="og:image:url" content="https://img.tidemark.example/shawls.jpg">`,
    }),
    '/belts': html({
      title: 'Belts made of old sails',
      theme: '<meta property="og:title" content="Belts made of old sails">',
      plugin: `${description('Every belt was a sail before, and no two are alike.')}\n${canonical('/belts')}
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="A belt on a workbench">`,
    }),
    '/events': html({
      title: 'Sewing evenings in the shop',
      theme: '',
      plugin: `${description('Bring something torn, take it home mended.')}\n<link rel="canonical" href="https://www.oilskin-and-twine.example/events">`,
    }),
  },
  expect: [
    { check: 'seo.canonical.missing', path: '/coats', result: 'fail', why: 'The only canonical link has an hreflang attribute, and Google does not use such a link for canonicalization.' },
    { check: 'seo.canonical.multiple', path: '/dresses', result: 'quiet', why: 'The canonical link with a media attribute is not used, so one canonical URL is left.' },
    { check: 'seo.canonical.multiple', path: '/gloves', result: 'fail', why: '/gloves/ and /gloves are two URLs, so the two canonical links contradict each other.' },
    { check: 'seo.meta_description.multiple', path: '/scarves', result: 'fail', why: 'The HTML standard allows one meta description per document; that both have the same text does not change that.' },
    { check: 'seo.meta_description.multiple', path: '/hats', result: 'quiet', why: 'og:description, twitter:description and itemprop="description" are other things than name="description".' },
    { check: 'seo.social.og_incomplete', path: '/shawls', result: 'quiet', why: 'og:image:url is identical to og:image, and the og:image before it is empty: the first with content counts.' },
    { check: 'seo.social.og_incomplete', path: '/belts', result: 'fail', why: 'Width, height and alternative text are given, but no og:image, og:image:url or og:image:secure_url.' },
    { check: 'seo.canonical.cross_host', path: '/events', result: 'fail', why: 'The canonical link still names the host the shop had before.' },
  ],
};
