import { page } from '../page.js';

const home = '<p><a href="/">Nordkai cellar and boats</a></p>';
const to = (location, status = 302) => ({ status, headers: { location } });

const age = page({ title: 'Are you eighteen or older?', path: '/age-check', body: home });
const region = page({ title: 'Choose your region', path: '/region', body: home });
const signIn = page({ title: 'Anmelden', path: '/anmelden', lang: 'de', body: home });
const search = page({ title: 'Search the notes', path: '/search', body: home });

export default {
  id: 'redirect-gates',
  about: 'Several pages that redirect to one: walls that ask for an age or a region first, a German sign-on page, a search page that took over old tags, and old addresses of the start page.',
  source: [
    'docs/CHECKS-SPEC.md: sxo.interstitial.redirect_gate',
    'https://developers.google.com/search/docs/appearance/avoid-intrusive-interstitials',
  ],
  maxPages: 60,
  routes: {
    '/': page({
      title: 'Nordkai cellar and boats',
      path: '/',
      body: `<h2>Cellar</h2>
<p><a href="/cider/north">Cider from the north slope</a>, <a href="/cider/south">cider from the south slope</a>, <a href="/cider/barrel">cider from the barrel</a></p>
<h2>Tides</h2>
<p><a href="/tides/west">Tides in the west</a>, <a href="/tides/east">tides in the east</a>, <a href="/tides/north">tides in the north</a></p>
<h2>Konto</h2>
<p><a href="/konto/rechnungen">Meine Rechnungen</a>, <a href="/konto/buchungen">meine Buchungen</a>, <a href="/konto/adresse">meine Adresse</a></p>
<h2>Notes by subject</h2>
<p><a href="/tag/sails">Notes on sails</a>, <a href="/tag/ropes">notes on ropes</a>, <a href="/tag/anchors">notes on anchors</a></p>
<h2>Older addresses</h2>
<p><a href="/index.php">Start page of the old site</a>, <a href="/welcome.html">welcome page of the old site</a>, <a href="/start">short address on our posters</a></p>
<p><a href="/age-check">Why we ask your age</a>, <a href="/region">regions we cover</a>, <a href="/anmelden">Anmeldung für Kunden</a>, <a href="/search">search the notes</a></p>`,
    }),
    '/cider/north': to('/age-check?u=%2Fcider%2Fnorth'),
    '/cider/south': to('/age-check?u=%2Fcider%2Fsouth'),
    '/cider/barrel': to('/age-check?u=%2Fcider%2Fbarrel'),
    '/age-check': age,
    '/age-check?u=%2Fcider%2Fnorth': age,
    '/age-check?u=%2Fcider%2Fsouth': age,
    '/age-check?u=%2Fcider%2Fbarrel': age,
    '/tides/west': to('/region?back=%252Ftides%252Fwest', 307),
    '/tides/east': to('/region?back=%252Ftides%252Feast', 307),
    '/tides/north': to('/region?back=%252Ftides%252Fnorth', 307),
    '/region': region,
    '/region?back=%252Ftides%252Fwest': region,
    '/region?back=%252Ftides%252Feast': region,
    '/region?back=%252Ftides%252Fnorth': region,
    '/konto/rechnungen': to('/anmelden?ziel=%2Fkonto%2Frechnungen'),
    '/konto/buchungen': to('/anmelden?ziel=%2Fkonto%2Fbuchungen'),
    '/konto/adresse': to('/anmelden?ziel=%2Fkonto%2Fadresse'),
    '/anmelden': signIn,
    '/anmelden?ziel=%2Fkonto%2Frechnungen': signIn,
    '/anmelden?ziel=%2Fkonto%2Fbuchungen': signIn,
    '/anmelden?ziel=%2Fkonto%2Fadresse': signIn,
    '/tag/sails': to('/search?q=sails', 301),
    '/tag/ropes': to('/search?q=ropes', 301),
    '/tag/anchors': to('/search?q=anchors', 301),
    '/search': search,
    '/search?q=sails': search,
    '/search?q=ropes': search,
    '/search?q=anchors': search,
    '/index.php': to('/', 301),
    '/welcome.html': to('/', 301),
    '/start': to('/', 301),
  },
  expect: [
    { check: 'sxo.interstitial.redirect_gate', path: '/age-check', result: 'fail', why: 'Three pages redirect to it, each with its own path in the parameter u: the separate page for input that Google warns of.' },
    { check: 'sxo.interstitial.redirect_gate', path: '/region', result: 'fail', why: 'Three pages redirect to it with their path in the parameter back, encoded twice; the spec decodes once or twice.' },
    { check: 'sxo.interstitial.redirect_gate', path: '/anmelden', result: 'quiet', why: 'Anmelden is German for sign in; a sign-on page is left out, because what lies behind it is not public.' },
    { check: 'sxo.interstitial.redirect_gate', path: '/search', result: 'quiet', why: 'The parameter carries a search word, not the address the visitor came from.' },
    { check: 'sxo.interstitial.redirect_gate', path: '/', result: 'quiet', why: 'Old addresses moved to the start page carry no address in the query, so there is no wall.' },
  ],
};
