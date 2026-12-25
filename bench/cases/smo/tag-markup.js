import { page, prose } from '../page.js';

const IMAGE = 'https://img.nordkai.example/share/quay.jpg';
const picture = `<meta property="og:image" content="${IMAGE}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="The north quay in the morning">`;
const words = (path, title, text) => `<meta property="og:title" content="${title}">
<meta property="og:type" content="website">
<meta property="og:url" content="{origin}${path}">
<meta property="og:description" content="${text}">`;
const home = '<p><a href="/">Nordkai boat school</a></p>';

export default {
  id: 'tag-markup',
  about: 'Open Graph tags as minifiers, template systems and plugins write them: unquoted, sharing an element with another name, given twice, commented out.',
  source: [
    'docs/CHECKS-SPEC.md: smo.og.image_missing, smo.og.required_missing, smo.og.outside_head',
    'https://ogp.me/',
    'https://html.spec.whatwg.org/multipage/syntax.html#optional-tags',
  ],
  routes: {
    '/': page({
      title: 'Nordkai boat school',
      path: '/',
      head: `${words('/', 'Nordkai boat school', 'Learn to sail and row at the north quay.')}\n${picture}`,
      body: `<ul>
<li><a href="/winter">Winter storage for boats</a></li>
<li><a href="/courses">Courses for beginners</a></li>
<li><a href="/charter">Charter with a skipper</a></li>
<li><a href="/boats">Boats of the school</a></li>
<li><a href="/prices">Prices for the season</a></li>
<li><a href="/about">People of the school</a></li>
<li><a href="/knots">Knots to learn first</a></li>
</ul>`,
    }),
    '/winter': {
      headers: { 'content-type': 'text/html; charset=utf-8' },
      body: `<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Winter storage for boats</title><meta name=description content="A dry shed for boats up to nine metres, from October to April."><link rel=canonical href={origin}/winter><meta property=og:title content="Winter storage for boats"><meta content=website property=og:type><meta property=og:url content={origin}/winter><meta property=og:description content="A dry shed for boats up to nine metres."><meta property=og:image content=${IMAGE}><meta property=og:image:width content=1200><meta property=og:image:height content=630><meta property=og:image:alt content="Boats on stands"><main><h1>Winter storage for boats</h1>${prose('Winter storage')}<p><a href=/>Nordkai boat school</a></main>`,
    },
    '/courses': {
      headers: { 'content-type': 'text/html; charset=utf-8' },
      body: `<!doctype html>
<html lang="en" prefix="og: https://ogp.me/ns#">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Courses for beginners</title>
<link rel="canonical" href="{origin}/courses">
<meta name="title" property="og:title" content="Courses for beginners">
<meta name="description" property="og:description" content="A week on the water, from the first knot to the first landing.">
<meta name="image" property="og:image" content="${IMAGE}">
<meta name="url" property="og:url" content="{origin}/courses">
<meta name="type" property="og:type" content="website">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Children in a small sailing boat">
</head>
<body>
<main>
<h1>Courses for beginners</h1>
${prose('A course for beginners')}
${home}
</main>
</body>
</html>`,
    },
    '/charter': page({
      title: 'Charter with a skipper',
      path: '/charter',
      head: `${words('/charter', 'Charter with a skipper', 'A day at sea with someone who knows the way.')}
<!-- Off until the new pictures are here:
${picture}
<meta name="twitter:image" content="${IMAGE}">
-->`,
      body: home,
    }),
    '/boats': page({
      title: 'Boats of the school',
      path: '/boats',
      head: `${words('/boats', 'Boats of the school', 'Six dinghies, two rowing boats and one old cutter.')}
${picture}
<!-- theme -->
<meta property="og:title" content="">
<meta property="og:description" content="">`,
      body: home,
    }),
    '/prices': page({
      title: 'Prices for the season',
      path: '/prices',
      head: `<meta property="og:locale" content="en_GB">
<meta property="og:site_name" content="Nordkai boat school">
<meta property="og:title" content="Prices for the season">
<meta property="og:description" content="What a course, a boat and a berth cost this year.">
<meta property="og:url" content="{origin}/prices">
${picture}`,
      body: home,
    }),
    '/about': page({
      title: 'People of the school',
      path: '/about',
      head: `${words('/about', 'People of the school', 'Who teaches, who repairs and who answers the phone.')}
<link rel="image_src" href="${IMAGE}">`,
      body: home,
    }),
    '/knots': page({
      title: 'Knots to learn first',
      path: '/knots',
      head: `${words('/knots', 'Knots to learn first', 'Four knots that hold a boat, a sail and a fender.')}
<meta property="og:image" content="">
<meta property="og:image:url" content="${IMAGE}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="The north quay in the morning">`,
      body: home,
    }),
  },
  expect: [
    { check: 'smo.og.required_missing', path: '/winter', result: 'quiet', why: 'All four tags are there; HTML allows attribute values without quotes and attributes in any order.' },
    { check: 'smo.og.outside_head', path: '/winter', result: 'quiet', why: 'The head tags are left out, as HTML allows; the parser puts the meta elements into the head all the same.' },
    { check: 'smo.og.required_missing', path: '/courses', result: 'quiet', why: 'Each tag has its property attribute; the name next to it does not take it away.' },
    { check: 'smo.og.image_missing', path: '/charter', result: 'fail', why: 'Both image tags stand inside an HTML comment, so the page has none.' },
    { check: 'smo.og.required_missing', path: '/boats', result: 'quiet', why: 'The first og:title and og:description have content, and the first tag is given preference during conflicts (ogp.me).' },
    { check: 'smo.og.required_missing', path: '/prices', result: 'fail', why: 'og:type is missing, one of the four properties the Open Graph protocol requires on every page.' },
    { check: 'smo.og.image_missing', path: '/about', result: 'fail', why: 'link rel="image_src" is not a sharing image of the protocol; og:image, its two variants and twitter:image are all missing.' },
    { check: 'smo.og.image_missing', path: '/knots', result: 'quiet', why: 'og:image is empty, but og:image:url, which ogp.me calls identical to og:image, names the image.' },
  ],
};
