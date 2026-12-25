import { page } from '../page.js';

const home = '<p><a href="/">Nordkai picture archive</a></p>';

export default {
  id: 'images-without-alt',
  about: 'Images without alt text whose markup only looks as if it named them, next to images whose markup says they need none.',
  source: [
    'docs/CHECKS-SPEC.md: media.image.alt_missing',
    'https://www.w3.org/WAI/WCAG22/Techniques/failures/F65',
    'https://html.spec.whatwg.org/multipage/images.html#alt',
    'https://www.w3.org/TR/html-aria/',
  ],
  routes: {
    '/': page({
      title: 'Nordkai picture archive',
      path: '/',
      body: `<ul>
<li><a href="/ferry">The evening ferry</a></li>
<li><a href="/crew">The lock crew</a></li>
<li><a href="/berths">Plan of the berths</a></li>
<li><a href="/lamp">The old harbour lamp</a></li>
<li><a href="/waves">How we draw waves</a></li>
<li><a href="/ropes">Ropes and splices</a></li>
<li><a href="/log">Log of the archive</a></li>
<li><a href="/depths">Depths of the outer harbour</a></li>
</ul>`,
    }),
    '/ferry': page({
      title: 'The evening ferry',
      path: '/ferry',
      body: `<picture alt="The evening ferry leaves the quay">
<source type="image/avif" srcset="/img/ferry-800.avif 800w, /img/ferry-1600.avif 1600w" sizes="100vw">
<img src="/img/ferry-1600.jpg" width="1600" height="1000" loading="lazy">
</picture>
${home}`,
    }),
    '/crew': page({
      title: 'The lock crew',
      path: '/crew',
      body: `<figure>
<img src="/img/anna.jpg" width="600" height="600">
<img src="/img/jonas.jpg" width="600" height="600">
<figcaption>Anna and Jonas run the lock on weekdays.</figcaption>
</figure>
${home}`,
    }),
    '/berths': page({
      title: 'Plan of the berths',
      path: '/berths',
      body: `<button type="button" aria-controls="plan" aria-expanded="false">Show the plan</button>
<div id="plan" class="lightbox" hidden><img src="/img/berth-plan.png" width="1400" height="900"></div>
${home}`,
    }),
    '/lamp': page({
      title: 'The old harbour lamp',
      path: '/lamp',
      body: `<img src="/img/lamp.jpg" width="900" height="1200" aria-label="" title="">
${home}`,
    }),
    '/waves': page({
      title: 'How we draw waves',
      path: '/waves',
      body: `<img src=/img/wave-border.svg width=1200 height=40 alt>
${home}`,
    }),
    '/ropes': page({
      title: 'Ropes and splices',
      path: '/ropes',
      body: `<img src="/img/rope-divider.svg" width="1200" height="24" role="none presentation">
${home}`,
    }),
    '/log': page({
      title: 'Log of the archive',
      path: '/log',
      body: `<img src="https://count.nordkai.example/hit.gif?page=log" style="width:1px;height:1px;border:0">
${home}`,
    }),
    '/depths': page({
      title: 'Depths of the outer harbour',
      path: '/depths',
      body: `<figure class="wp-block-image size-large is-style-default"><a href="https://media.nordkai.example/depths-full.png"><img decoding="async" src="https://media.nordkai.example/depths-1024x640.png" width="1024" height="640" class="wp-image-88"/></a><figcaption class="wp-element-caption">Depths in the outer harbour, measured in March</figcaption></figure>
${home}`,
    }),
  },
  expect: [
    { check: 'media.image.alt_missing', path: '/ferry', result: 'fail', why: 'alt belongs on the img; on the picture element it means nothing, so the image has no text alternative.' },
    { check: 'media.image.alt_missing', path: '/crew', result: 'fail', why: 'A caption stands in for alt only when the image is the only content of the figure, and here are two images.' },
    { check: 'media.image.alt_missing', path: '/berths', result: 'fail', why: 'Hiding counts only on the image itself; this one appears when the box around it opens and needs its alt then.' },
    { check: 'media.image.alt_missing', path: '/lamp', result: 'fail', why: 'aria-label and title are there but empty, so the image has no alt and no other text alternative.' },
    { check: 'media.image.alt_missing', path: '/waves', result: 'quiet', why: 'An alt attribute without a value is alt="", the markup for a decorative image.' },
    { check: 'media.image.alt_missing', path: '/ropes', result: 'quiet', why: 'The role list "none presentation" removes the image from what assistive technology reads, which is allowed without alt.' },
    { check: 'media.image.alt_missing', path: '/log', result: 'quiet', why: 'An image set to one pixel by one in its style is a tracking pixel, not content.' },
    { check: 'media.image.alt_missing', path: '/depths', result: 'quiet', why: 'The linked image is the only content of a figure that has a caption.' },
  ],
};
