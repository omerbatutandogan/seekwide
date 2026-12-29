import { page } from '../page.js';

const home = '<p><a href="/">Nordkai chart room</a></p>';

export default {
  id: 'script-hrefs',
  about: 'Links that open a page only through a script, next to script links that open no page at all.',
  source: [
    'docs/CHECKS-SPEC.md: links.anchor.uncrawlable',
    'https://developers.google.com/search/docs/crawling-indexing/links-crawlable',
  ],
  routes: {
    '/': page({
      title: 'Nordkai chart room',
      path: '/',
      body: `<ul>
<li><a href="/boats">Boats for sale</a></li>
<li><a href="/charts">Sea charts</a></li>
<li><a href="/tides">Tide tables</a></li>
<li><a href="/plan">Plan of the berths</a></li>
<li><a href="/knots">Knots for beginners</a></li>
<li><a href="/logbook">Logbook of the pilot boat</a></li>
<li><a href="/office">Office hours</a></li>
<li><a href="/weather">Weather at the mole</a></li>
</ul>`,
    }),
    '/boats': page({
      title: 'Boats for sale',
      path: '/boats',
      body: `<table id="ctl00_Main_gvBoats">
<tr><th>Boat</th><th>Year</th></tr>
<tr><td>Osprey</td><td>2019</td></tr>
<tr class="pager"><td colspan="2"><span>1</span> <a href="javascript:__doPostBack('ctl00$Main$gvBoats','Page$2')">2</a></td></tr>
</table>
${home}`,
    }),
    '/charts': page({
      title: 'Sea charts',
      path: '/charts',
      body: `<a class="mdc-button" routerLink="/charts/north-sea" routerLinkActive="active">North Sea charts</a>
${home}`,
    }),
    '/tides': page({
      title: 'Tide tables',
      path: '/tides',
      body: `<a class="card-link" data-href="/tides/west-coast" tabindex="0">Tides on the west coast</a>
${home}`,
    }),
    '/plan': page({
      title: 'Plan of the berths',
      path: '/plan',
      body: `<a href="JavaScript:window.open(%27/plan/berths%27,%27plan%27)">Berths one to forty</a>
${home}`,
    }),
    '/knots': page({
      title: 'Knots for beginners',
      path: '/knots',
      body: `<p>Start with the <a href="javascript:void 0" class="has-tooltip" aria-describedby="tip-bowline">bowline</a>.
<span role="tooltip" id="tip-bowline">A loop that does not slip and is easy to untie.</span></p>
${home}`,
    }),
    '/logbook': page({
      title: 'Logbook of the pilot boat',
      path: '/logbook',
      body: `<p><a href="javascript:history.back(-1)" class="back">Back to the last page</a></p>
${home}`,
    }),
    '/office': page({
      title: 'Office hours',
      path: '/office',
      body: `<p>Call <a href="tel:+441632960123" onclick="gtag('event', 'phone_call')">01632 960123</a> between nine and five.</p>
${home}`,
    }),
    '/weather': page({
      title: 'Weather at the mole',
      path: '/weather',
      body: `<h2><a name="forecast"></a>Forecast for three days</h2>
<p>Wind from the west, four to five.</p>
<h2><a id="records">Records since the first gauge</a></h2>
<p>The strongest gust reached 142 km/h.</p>
${home}`,
    }),
  },
  expect: [
    { check: 'links.anchor.uncrawlable', path: '/boats', result: 'fail', why: 'The second page of the list opens through __doPostBack; a javascript: URL whose script may open a page is no web address.' },
    { check: 'links.anchor.uncrawlable', path: '/charts', result: 'fail', why: 'An a element with routerLink and no href is the first example on Google\'s page of a link it does not recommend.' },
    { check: 'links.anchor.uncrawlable', path: '/tides', result: 'fail', why: 'The link has no href and names its page in data-href, which a script reads.' },
    { check: 'links.anchor.uncrawlable', path: '/plan', result: 'fail', why: 'The scheme is read in any case and the script percent-decoded: window.open(\'/plan/berths\') opens a page.' },
    { check: 'links.anchor.uncrawlable', path: '/knots', result: 'quiet', why: 'void 0 does nothing and the element has no handler: a control that opens no page is not a unit.' },
    { check: 'links.anchor.uncrawlable', path: '/logbook', result: 'quiet', why: 'The script only goes back, which opens no page for a crawler to find, whatever argument history.back is given.' },
    { check: 'links.anchor.uncrawlable', path: '/office', result: 'quiet', why: 'A tel: link hands over to the phone and opens no page; the click handler only counts the call.' },
    { check: 'links.anchor.uncrawlable', path: '/weather', result: 'quiet', why: 'An a element without href and without a handler is a place to jump to, not a link.' },
  ],
};
