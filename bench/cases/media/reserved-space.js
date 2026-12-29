import { page, prose } from '../page.js';

const home = '<p><a href="/">Nordkai sail loft</a></p>';

export default {
  id: 'reserved-space',
  about: 'Images whose attributes, inline style or utility classes keep room for them before they load, and images that only seem to.',
  source: [
    'docs/CHECKS-SPEC.md: media.image.dimensions_missing',
    'https://web.dev/articles/optimize-cls',
  ],
  routes: {
    '/': page({
      title: 'Nordkai sail loft',
      path: '/',
      body: `<ul>
<li><a href="/repair">How a torn sail is mended</a></li>
<li><a href="/deck">Working on deck</a></li>
<li><a href="/cabin">Cushions for the cabin</a></li>
<li><a href="/cloth">Cloth by the metre</a></li>
<li><a href="/hull">Covers for the hull</a></li>
<li><a href="/ropes">Ropes from the walk next door</a></li>
<li><a href="/hours">Opening hours of the loft</a></li>
</ul>`,
    }),
    '/repair': page({
      title: 'How a torn sail is mended',
      path: '/repair',
      body: `<article>
<header>
<p>Written in the loft in April</p>
<img src="/img/torn-sail.jpg" alt="A sail with a tear along the seam">
</header>
<p>First the tear is cleaned, then the cloth is laid flat.</p>
</article>
${home}`,
    }),
    '/deck': page({
      title: 'Working on deck',
      path: '/deck',
      body: `<img src="/img/deck.jpg" alt="Two people fold a sail on deck" style="display:block;max-width:100%;max-height:420px;border-width:2px">
${home}`,
    }),
    '/cabin': page({
      title: 'Cushions for the cabin',
      path: '/cabin',
      body: `<img src="/img/cushions.jpg" alt="Blue cushions on a bench" width="100%" height="auto">
${home}`,
    }),
    '/cloth': page({
      title: 'Cloth by the metre',
      path: '/cloth',
      body: `<img src="/img/cloth.jpg" alt="Rolls of white cloth on a shelf" class="w-full h-auto rounded-lg object-cover">
${home}`,
    }),
    '/hull': page({
      title: 'Covers for the hull',
      path: '/hull',
      body: `<div style="position:relative;height:360px"><img alt="A boat under a green cover" loading="lazy" decoding="async" data-nimg="fill" src="/_next/image?url=%2Fcover.jpg&amp;w=1920&amp;q=75" style="position:absolute;height:100%;width:100%;left:0;top:0;right:0;bottom:0;object-fit:cover;color:transparent"></div>
${home}`,
    }),
    '/ropes': page({
      title: 'Ropes from the walk next door',
      path: '/ropes',
      body: `<img src="/img/ropes.jpg" alt="Coils of rope in three colours" class="md:aspect-[4/3] aspect-square w-full rounded-lg object-cover">
${home}`,
    }),
    '/hours': {
      headers: { 'content-type': 'text/html; charset=utf-8' },
      body: `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Opening hours of the loft</title>
<meta name="description" content="When the sail loft at the north quay is open, and who answers the door.">
<link rel="canonical" href="{origin}/hours">
</head>
<body>
<header><a href="/"><img src="/img/logo.svg" alt="Nordkai sail loft"></a></header>
<main>
<h1>Opening hours of the loft</h1>
${prose('The sail loft')}
</main>
<footer><img src="/img/guild-badge.svg" alt="Member of the sailmakers' guild"></footer>
</body>
</html>`,
    },
  },
  expect: [
    { check: 'media.image.dimensions_missing', path: '/repair', result: 'fail', why: 'The header belongs to an article, so its image is content, and it has neither width and height nor a style that keeps room for it.' },
    { check: 'media.image.dimensions_missing', path: '/deck', result: 'fail', why: 'max-width and max-height only cap the size; the image has no width, no height and no aspect-ratio.' },
    { check: 'media.image.dimensions_missing', path: '/cabin', result: 'fail', why: 'height="auto" is no number, so the height attribute gives the browser nothing to reserve.' },
    { check: 'media.image.dimensions_missing', path: '/cloth', result: 'fail', why: 'The utility classes set the width and leave the height to the file (h-auto).' },
    { check: 'media.image.dimensions_missing', path: '/hull', result: 'quiet', why: 'The inline style places the image absolutely and gives it both sizes, so it moves nothing.' },
    { check: 'media.image.dimensions_missing', path: '/ropes', result: 'quiet', why: 'The classes aspect-square and aspect-[4/3] give the image an aspect ratio.' },
    { check: 'media.image.dimensions_missing', path: '/hours', result: 'quiet', why: 'The only images are the logo and a badge in the page\'s own header and footer, which are not content images.' },
  ],
};
