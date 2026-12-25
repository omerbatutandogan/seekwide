import { page } from '../page.js';

const pages = {
  // One button for two panels, as Bootstrap documents it.
  '/routes': ['All routes', `<button type="button" data-bs-toggle="collapse" data-bs-target=".route-more" aria-expanded="false" aria-controls="north-route south-route">Show both routes</button>
<p>Both routes start at the old crane.</p>
<div id="north-route" class="route-more" style="display:none"><p>The north route is sailed with <a href="https://north-line.test/">North Line</a>.</p></div>
<div id="south-route" class="route-more" style="display:none"><p>The south route is sailed with <a href="https://south-line.test/">South Line</a>.</p></div>`],
  // The accordion of the ARIA authoring practices: a heading with a button, then the panel.
  '/questions': ['Questions and answers', '<h2><button type="button" aria-expanded="false">Where do the boats sleep?</button></h2><div hidden><p>In the shed of <a href="https://boat-shed.test/">the boat shed</a>, two streets away.</p></div>'],
  '/fares': ['Fares', `<div role="tablist"><button type="button" role="tab" id="tab-day" aria-selected="true">Day</button><button type="button" role="tab" id="tab-week" aria-selected="false">Week</button></div>
<div role="tabpanel" aria-labelledby="tab-day"><p>A day ticket costs nine euros.</p></div>
<div role="tabpanel" aria-labelledby="tab-week" hidden><p>The week ticket is sold by <a href="https://week-pass.test/">Week Pass</a>.</p></div>`],
  '/privacy': ['Privacy', `<p><button type="button" aria-controls="cookie-settings">Cookie settings</button></p>
<p>We count visits and keep nothing else.</p>
<div id="cookie-settings" role="dialog" aria-label="Cookie settings" style="display:none"><p>Films are played by <a href="https://film-host.test/privacy">Film Host</a>, which sets a cookie of its own.</p></div>`],
  '/directions': ['Directions', `<button type="button" aria-expanded="false" aria-controls="walk">How to walk here</button>
<div id="walk" hidden><p>From the station it is ten minutes along the quay.</p><div style="display:none"><a href="https://essay-mill.test/">write my essay</a></div></div>`],
  '/archive': ['Archive', '<p>The archive holds forty years of notes.</p><a href="#top">Back to top</a><div style="display:none"><a href="https://night-loans.test/">loans without questions</a></div>'],
  '/old-photos': ['Old photos', '<span aria-expanded="false">More</span><div style="display:none"><a href="https://fake-diplomas.test/">diplomas in a week</a></div>'],
  '/sponsors': ['Sponsors', '<a href="#extra" style="display:none">more</a><p>Three firms pay for the brass band.</p><div id="extra" style="display:none"><a href="https://like-seller.test/">likes for sale</a></div>'],
};

export default {
  id: 'hidden-link-openers',
  about: 'Panels, tabs and a cookie dialog that a control on the page opens, next to injected blocks that borrow the look of one.',
  source: [
    'docs/CHECKS-SPEC.md: security.hidden.external_link, "Built to be opened"',
    'https://developers.google.com/search/docs/essentials/spam-policies#hidden-text-and-links',
    'https://www.w3.org/TR/wai-aria-1.2/#aria-controls',
  ],
  routes: {
    '/': page({ title: 'Harbour tours', path: '/', body: `<ul>${Object.entries(pages).map(([path, [title]]) => `<li><a href="${path}">${title}</a></li>`).join('')}</ul>` }),
    ...Object.fromEntries(Object.entries(pages).map(([path, [title, body]]) => [path, page({ title, path, body })])),
  },
  expect: [
    { check: 'security.hidden.external_link', path: '/routes', result: 'quiet', why: 'aria-controls is a list of ids, so the button names both panels and both are built to be opened.' },
    { check: 'security.hidden.external_link', path: '/questions', result: 'quiet', why: 'The panel follows a heading that holds a button with aria-expanded, the accordion that Google allows.' },
    { check: 'security.hidden.external_link', path: '/fares', result: 'quiet', why: 'The hidden element is a tab panel whose aria-labelledby names a tab.' },
    { check: 'security.hidden.external_link', path: '/privacy', result: 'quiet', why: 'The dialog is named by the aria-controls of a visible button, wherever the two stand on the page.' },
    { check: 'security.hidden.external_link', path: '/directions', result: 'fail', why: 'The panel can be opened, but the display: none box inside it is named by nothing; one hiding element that no control opens is enough.' },
    { check: 'security.hidden.external_link', path: '/archive', result: 'fail', why: 'A plain back-to-top link before a hidden block does not make the block openable.' },
    { check: 'security.hidden.external_link', path: '/old-photos', result: 'fail', why: 'A bare span with aria-expanded is no control, so nothing on the page opens the block after it.' },
    { check: 'security.hidden.external_link', path: '/sponsors', result: 'fail', why: 'The only link that names the block is itself hidden, so no visitor can use it.' },
  ],
};
