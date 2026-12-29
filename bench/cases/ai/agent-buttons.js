import { page } from '../page.js';

const icon = (path) => `<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24"><path d="${path}"/></svg>`;

const pages = {
  '/search': ['Search the archive', '<form role="search" action="/search"><label for="q">Search for</label><input type="search" id="q" name="q"><button type="submit"><span aria-hidden="true">&#8981;</span></button></form>'],
  '/basket': ['Basket', '<p>Nothing in it yet.</p><button type="button"><img src="/icons/basket.svg" width="24" height="24"></button>'],
  '/book-now': ['Book a seat', `<button type="button"><span style="display:none">Book a seat</span>${icon('M4 5h16v14H4z')}</button>`],
  '/film': ['The harbour film', `<label for="play">Play the harbour film</label> <button type="button" id="play">${icon('M8 5v14l11-7z')}</button>`],
  '/photos': ['Photos', `<button type="button"><svg width="24" height="24" viewBox="0 0 24 24" role="img"><title>Previous photo</title><path d="M15 5l-7 7 7 7"/></svg></button>
<img src="/img/quay.jpg" alt="The quay at sunrise" width="800" height="533">
<button type="button"><svg width="24" height="24" viewBox="0 0 24 24" role="img"><title>Next photo</title><path d="M9 5l7 7-7 7"/></svg></button>`],
  '/newsletter': ['Newsletter', `<button type="button" aria-expanded="false" aria-controls="letter-box">Get the newsletter</button>
<div id="letter-box" hidden><p>It comes on Fridays.</p><button type="button">${icon('M6 6l12 12M18 6L6 18')}</button></div>`],
  '/entry-form': ['Entry form', '<form action="/entry" method="post"><label for="boat">Name of the boat</label><input type="text" id="boat" name="boat"><input type="reset"><input type="submit"></form>'],
  '/ask-for-a-tour': ['Ask for a tour', '<form action="/ask" method="post" toolname="ask_for_a_tour"><label for="day">Day</label><input type="date" id="day" name="day"><button type="submit">Ask</button></form>'],
};

export default {
  id: 'agent-buttons',
  about: 'Icon buttons that get a name from a label, an SVG title or the browser, icon buttons that only seem to have one, and a form declared as half a WebMCP tool.',
  source: [
    'docs/CHECKS-SPEC.md: ai.agent.button_unnamed, ai.agent.webmcp_incomplete',
    'https://www.w3.org/TR/html-aam-1.0/#button-element-accessible-name-computation',
    'https://www.w3.org/TR/accname-1.2/',
    'https://developer.chrome.com/docs/lighthouse/agentic-browsing/webmcp-schema-validity',
  ],
  routes: {
    '/': page({ title: 'Harbour tours', path: '/', body: `<ul>${Object.entries(pages).map(([path, [title]]) => `<li><a href="${path}">${title}</a></li>`).join('')}</ul>` }),
    ...Object.fromEntries(Object.entries(pages).map(([path, [title, body]]) => [path, page({ title, path, body })])),
  },
  expect: [
    { check: 'ai.agent.button_unnamed', path: '/search', result: 'fail', why: 'The only text of the button is aria-hidden, so it is no part of the accessible name.' },
    { check: 'ai.agent.button_unnamed', path: '/basket', result: 'fail', why: 'The image inside the button has no alt text, and nothing else names the button.' },
    { check: 'ai.agent.button_unnamed', path: '/book-now', result: 'fail', why: 'The text inside the button is display: none and so out of the accessibility tree; the icon has no name.' },
    { check: 'ai.agent.button_unnamed', path: '/film', result: 'quiet', why: 'A button is a labelable element: HTML-AAM names it by its label element before it looks at its content.' },
    { check: 'ai.agent.button_unnamed', path: '/photos', result: 'quiet', why: 'The title inside the SVG names each arrow.' },
    { check: 'ai.agent.button_unnamed', path: '/newsletter', result: 'quiet', why: 'The button without a name stands in a panel with the hidden attribute; only visible buttons are judged, and the visible one has text.' },
    { check: 'ai.agent.button_unnamed', path: '/entry-form', result: 'quiet', why: 'The browser names a submit and a reset input that has no value.' },
    { check: 'ai.agent.webmcp_incomplete', path: '/ask-for-a-tour', result: 'fail', why: 'The form has a toolname and no tooldescription, one of the two conditions under which Lighthouse\'s audit fails.' },
  ],
};
