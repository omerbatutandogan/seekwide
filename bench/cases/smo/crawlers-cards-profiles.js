import { page } from '../page.js';

const og = (path, title) => `<meta property="og:title" content="${title}">
<meta property="og:type" content="website">
<meta property="og:url" content="{origin}${path}">
<meta property="og:description" content="${title}, with times, prices and the people who run it.">`;
const IMAGE = 'https://img.nordkai.example/share/oars.jpg';
const picture = `<meta property="og:image" content="${IMAGE}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Oars against the shed wall">`;
const home = '<p><a href="/">Nordkai rowing club</a></p>';

export default {
  id: 'crawlers-cards-profiles',
  about: 'A robots.txt that names the preview crawler in a group of several, card types, the size and text of the sharing image, and links to fediverse profiles.',
  source: [
    'docs/CHECKS-SPEC.md: smo.robots.preview_bot_blocked, smo.twitter.card_invalid, smo.og.image_size_undeclared, smo.og.image_alt_missing, smo.profiles.rel_me_missing',
    'https://www.rfc-editor.org/rfc/rfc9309.html#section-2.2',
    'https://docs.joinmastodon.org/user/profile/',
  ],
  routes: {
    '/robots.txt': {
      headers: { 'content-type': 'text/plain; charset=utf-8' },
      body: `User-agent: *
Disallow: /intern/

# site copiers
User-agent: SiteSnatcher
User-agent: FacebookExternalHit
User-agent: PageVacuum

Disallow: /
`,
    },
    '/': page({
      title: 'Nordkai rowing club',
      path: '/',
      head: `${og('/', 'Nordkai rowing club')}\n${picture}`,
      body: `<ul>
<li><a href="/boats">Boats in the shed</a></li>
<li><a href="/courses">Rowing for beginners</a></li>
<li><a href="/weather">Weather on the river</a></li>
<li><a href="/prices">What a year costs</a></li>
</ul>
<p>Follow <a href="https://social.nordkai.example/@rowing" rel="noopener me" target="_blank">the club</a> or
<a href="https://fedi.tarnvik.example/@nordkai_race" rel="noopener noreferrer" target="_blank">our race team</a>.</p>`,
    }),
    '/boats': page({
      title: 'Boats in the shed',
      path: '/boats',
      head: `${og('/boats', 'Boats in the shed')}\n${picture}\n<meta name="twitter:card" content="summary-large-image">`,
      body: home,
    }),
    '/courses': page({
      title: 'Rowing for beginners',
      path: '/courses',
      head: `${og('/courses', 'Rowing for beginners')}\n${picture}\n<meta name="twitter:card" content=" summary_large_image ">`,
      body: home,
    }),
    '/weather': page({
      title: 'Weather on the river',
      path: '/weather',
      head: `${og('/weather', 'Weather on the river')}
<meta property="og:image" content="${IMAGE}">
<meta property="og:image:width" content="1200">
<meta name="twitter:image:alt" content="Oars against the shed wall">`,
      body: home,
    }),
    '/prices': page({
      title: 'What a year costs',
      path: '/prices',
      head: `${og('/prices', 'What a year costs')}
<meta name="twitter:card" content="summary">
<meta name="twitter:image" content="${IMAGE}">`,
      body: home,
    }),
  },
  expect: [
    { check: 'smo.robots.preview_bot_blocked', path: '/', result: 'fail', why: 'The three User-agent lines and the rule after the blank line are one group (RFC 9309), and crawler names are compared without regard to case.' },
    { check: 'smo.profiles.rel_me_missing', path: '/', result: 'quiet', match: 'social.nordkai.example', why: 'The link to this profile has me among its rel values.' },
    { check: 'smo.profiles.rel_me_missing', path: '/', result: 'fail', match: 'fedi.tarnvik.example', why: 'No page links to this profile with rel="me", which Mastodon needs to verify the site.' },
    { check: 'smo.twitter.card_invalid', path: '/boats', result: 'fail', why: 'summary-large-image with hyphens is none of the four card types; the type is summary_large_image.' },
    { check: 'smo.twitter.card_invalid', path: '/courses', result: 'quiet', why: 'Without the spaces around it the value is summary_large_image.' },
    { check: 'smo.og.image_size_undeclared', path: '/weather', result: 'fail', why: 'og:image:width is given and og:image:height is not; a preview needs both.' },
    { check: 'smo.og.image_alt_missing', path: '/weather', result: 'quiet', why: 'twitter:image:alt describes the image, and the spec counts it as well as og:image:alt.' },
    { check: 'smo.og.image_size_undeclared', path: '/prices', result: 'quiet', why: 'The page has a twitter:image and no og:image, so there is no og:image whose size it could declare.' },
  ],
};
