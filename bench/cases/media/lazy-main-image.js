import { page } from '../page.js';

const home = '<p><a href="/">Nordkai regatta week</a></p>';

export default {
  id: 'lazy-main-image',
  about: 'Pages that mark an image as the most important one and also load it late, next to pages where the two marks sit on different images.',
  source: [
    'docs/CHECKS-SPEC.md: media.image.lazy_priority',
    'https://web.dev/articles/optimize-lcp',
    'https://html.spec.whatwg.org/multipage/common-microsyntaxes.html#keywords-and-enumerated-attributes',
  ],
  routes: {
    '/': page({
      title: 'Nordkai regatta week',
      path: '/',
      body: `<ul>
<li><a href="/start">The start on Saturday</a></li>
<li><a href="/course">The course around the island</a></li>
<li><a href="/finish">The finish at the mole</a></li>
<li><a href="/winners">Winners of the last years</a></li>
<li><a href="/boats">Boats that take part</a></li>
<li><a href="/pictures">Pictures of the week</a></li>
</ul>`,
    }),
    '/start': page({
      title: 'The start on Saturday',
      path: '/start',
      body: `<img src="/img/start-line.webp" width="1600" height="900" alt="Boats at the start line" decoding="async" loading="Lazy" fetchPriority="HIGH">
${home}`,
    }),
    '/course': page({
      title: 'The course around the island',
      path: '/course',
      head: `<link rel="preload" as="image" imageSrcSet="/_next/image?url=%2Fimg%2Fcourse.jpg&amp;w=828&amp;q=75 1x, /_next/image?url=%2Fimg%2Fcourse.jpg&amp;w=1920&amp;q=75 2x"/>`,
      body: `<img alt="Chart of the course" loading="lazy" width="828" height="552" decoding="async" data-nimg="1" srcSet="/_next/image?url=%2Fimg%2Fcourse.jpg&amp;w=828&amp;q=75 1x, /_next/image?url=%2Fimg%2Fcourse.jpg&amp;w=1920&amp;q=75 2x" src="/_next/image?url=%2Fimg%2Fcourse.jpg&amp;w=1920&amp;q=75">
${home}`,
    }),
    '/finish': page({
      title: 'The finish at the mole',
      path: '/finish',
      head: '<link rel="preload" as="image" href="{origin}/img/finish.webp" type="image/webp">',
      body: `<img src="img/finish.webp" width="1600" height="900" alt="The first boat crosses the line" loading="lazy">
${home}`,
    }),
    '/winners': page({
      title: 'Winners of the last years',
      path: '/winners',
      head: '<link rel="preload" as="image" href="/img/winners.webp">',
      body: `<img src="/img/winners.webp" width="1600" height="900" alt="The crew of the winning boat">
<dialog id="zoom"><img src="/img/winners.webp" width="1600" height="900" alt="The crew of the winning boat, enlarged" loading="lazy"></dialog>
${home}`,
    }),
    '/boats': page({
      title: 'Boats that take part',
      path: '/boats',
      head: '<link rel="preload" as="image" href="/img/class-flag.svg">',
      body: `<img src="/img/class-flag.svg" width="320" height="200" alt="Flag of the boat class">
<img src="/img/boat-7.webp" width="800" height="600" alt="Boat number seven" loading="lazy">
<img src="/img/boat-9.webp" width="800" height="600" alt="Boat number nine" loading="lazy">
${home}`,
    }),
    '/pictures': page({
      title: 'Pictures of the week',
      path: '/pictures',
      body: `<img src="/img/evening.webp" width="1600" height="900" alt="The quay in the evening" fetchpriority="high">
<img src="/img/tents.webp" width="800" height="600" alt="Tents on the meadow" loading="lazy" fetchpriority="low">
<img src="/img/band.webp" width="800" height="600" alt="The band on the pontoon" loading="lazy" fetchpriority="auto">
${home}`,
    }),
  },
  expect: [
    { check: 'media.image.lazy_priority', path: '/start', result: 'fail', why: 'One image carries the priority hint and loads late; HTML compares the names and keywords of both attributes without regard to case.' },
    { check: 'media.image.lazy_priority', path: '/course', result: 'fail', why: 'The files in the preload\'s imagesrcset are those of the image\'s srcset, and that image is lazy.' },
    { check: 'media.image.lazy_priority', path: '/finish', result: 'fail', why: 'The preload names the file with its full address and the lazy image by a relative one; it is the same file.' },
    { check: 'media.image.lazy_priority', path: '/winners', result: 'quiet', why: 'The preloaded file is loaded eagerly by the first image; its lazy copy in the dialog delays nothing.' },
    { check: 'media.image.lazy_priority', path: '/boats', result: 'quiet', why: 'The preloaded flag loads eagerly and the lazy images are other files.' },
    { check: 'media.image.lazy_priority', path: '/pictures', result: 'quiet', why: 'Only the first image is marked as important, and it is not lazy; the others have low or automatic priority.' },
  ],
};
