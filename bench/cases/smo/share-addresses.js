import { page } from '../page.js';

const og = ({ title, url, image = 'https://img.nordkai.example/share/line.jpg' }) => `<meta property="og:title" content="${title}">
<meta property="og:type" content="website">
<meta property="og:url" content="${url}">
<meta property="og:description" content="${title}, with times, prices and the people who run it.">
<meta property="og:image" content="${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="The ferry at the north quay">`;
const home = '<p><a href="/">Tarnvik island line</a></p>';

const ferry = page({
  title: 'The ferry and its crew',
  path: '/f%C3%A4hre',
  head: og({ title: 'The ferry and its crew', url: '{origin}/fähre' }),
  body: home,
});
const tide = page({
  title: 'Water level at station twelve',
  path: '/tide',
  canonical: '{origin}/tide?station=12&amp;sidebar=off',
  head: og({ title: 'Water level at station twelve', url: '{origin}/tide?station=12&amp;sidebar=off' }),
  body: home,
});

export default {
  id: 'share-addresses',
  about: 'The addresses in og:image and og:url: without a scheme, relative, in capitals, with an umlaut written in two ways, with campaign parameters.',
  source: [
    'docs/CHECKS-SPEC.md: smo.og.image_not_absolute, smo.og.url_mismatch, smo.robots.preview_bot_blocked',
    'https://developers.facebook.com/documentation/business-messaging/whatsapp/link-previews/',
    'https://ogp.me/',
  ],
  routes: {
    '/': page({
      title: 'Tarnvik island line',
      path: '/',
      head: og({ title: 'Tarnvik island line', url: '{origin}/' }),
      body: `<ul>
<li><a href="/fares">Fares for the season</a></li>
<li><a href="/crew">Work on board</a></li>
<li><a href="/draft">The new pier, a first draft</a></li>
<li><a href="/fähre">The ferry and its crew</a></li>
<li><a href="/stops">All stops of the line</a></li>
<li><a href="/summer">Summer trips</a></li>
<li><a href="/tide?station=12&amp;sidebar=off">Water level at station twelve</a></li>
</ul>`,
    }),
    '/robots.txt': {
      headers: { 'content-type': 'text/plain; charset=utf-8' },
      body: 'User-agent: *\nDisallow: /intern/\n\n# no training\nUser-agent: meta-externalagent\nUser-agent: FacebookBot\nDisallow: /\n',
    },
    '/fares': page({
      title: 'Fares for the season',
      path: '/fares',
      head: og({ title: 'Fares for the season', url: '{origin}/fares', image: 'www.tarnvik.example/img/fares.jpg' }),
      body: home,
    }),
    '/crew': page({
      title: 'Work on board',
      path: '/crew',
      head: og({ title: 'Work on board', url: '{origin}/crew', image: '\n  HTTPS://img.tarnvik.example/share/crew.jpg\n' }),
      body: home,
    }),
    '/draft': page({
      title: 'The new pier, a first draft',
      path: '/draft',
      head: `<meta name="robots" content="noindex">\n${og({ title: 'The new pier, a first draft', url: '{origin}/draft', image: 'img/pier.jpg' })}`,
      body: home,
    }),
    '/f%C3%A4hre': ferry,
    '/fähre': ferry,
    '/stops': page({
      title: 'All stops of the line',
      path: '/stops',
      head: og({ title: 'All stops of the line', url: '{origin}/' }),
      body: home,
    }),
    '/summer': page({
      title: 'Summer trips',
      path: '/summer',
      head: og({ title: 'Summer trips', url: '{origin}/summer?UTM_Source=newsletter&amp;UTM_Medium=email' }),
      body: home,
    }),
    '/tide': tide,
    '/tide?station=12&sidebar=off': tide,
  },
  expect: [
    { check: 'smo.og.image_not_absolute', path: '/fares', result: 'fail', why: 'www.tarnvik.example/… has no http:// or https:// in front, so it is a relative path and no absolute URL.' },
    { check: 'smo.og.image_not_absolute', path: '/crew', result: 'quiet', why: 'Without the spaces around it the value starts with HTTPS://, and the case of the scheme does not matter.' },
    { check: 'smo.og.image_not_absolute', path: '/draft', result: 'fail', why: 'og:image is a relative path; the check reads every html page, and a noindex page is shared like any other.' },
    { check: 'smo.og.url_mismatch', path: '/f%C3%A4hre', result: 'quiet', why: 'og:url and the canonical name the same address, one with ä as a letter, one with it percent-encoded.' },
    { check: 'smo.og.url_mismatch', path: '/stops', result: 'fail', why: 'og:url names the start page, while the canonical names this page.' },
    { check: 'smo.og.url_mismatch', path: '/summer', result: 'fail', why: 'og:url carries campaign parameters; the spec reads them in any letter case.' },
    { check: 'smo.og.url_mismatch', path: '/tide?station=12&sidebar=off', result: 'quiet', why: 'og:url equals the canonical, and sidebar is not the session parameter sid.' },
    { check: 'smo.robots.preview_bot_blocked', path: '/', result: 'quiet', why: 'robots.txt turns away two other crawlers of the same company; facebookexternalhit may fetch the start page.' },
  ],
};
