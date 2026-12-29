import { page } from '../page.js';

const form = (body, attributes = '') => `<form action="/send" method="post"${attributes}>${body}<button type="submit">Send</button></form>`;

const pages = {
  '/contact': ['Contact', form('<label for="msg">Message</label><textarea id="msg" name="message" rows="5"></textarea><div style="position:absolute;left:-5000px" aria-hidden="true"><input type="text" name="b_7f3a_19" tabindex="-1" value=""></div>')],
  '/booking': ['Booking', `${form('<label for="day">Day</label><input type="date" id="day" name="day">', ' id="booking"')}<h2>Anything else</h2><textarea name="remarks" form="booking" rows="4"></textarea>`],
  '/boat-list': ['Your boats', `${form('<label for="boat">Boat</label><input type="text" id="boat" name="boat[]">')}<template id="one-more-boat"><p><input type="text" name="boat[]"> <select name="kind[]"><option>Sail</option><option>Motor</option></select></p></template>`],
  '/ask': ['Ask the skipper', form('<label for="mail">Your address for the answer</label><input type="email" id="e-mail" name="email" autocomplete="email" placeholder="name@example.test">')],
  '/find': ['Find a tour', form('<input type="text" name="q" title="Name of the tour" placeholder="Sunset tour">')],
  '/tide-alert': ['Tide alert', form('<input type="number" name="level" aria-describedby="level-hint"><p id="level-hint">Level in centimetres from which we write to you</p>')],
  '/lost-property': ['Lost property', form('<label class="with-icon"><span class="icon" aria-hidden="true">&#9998;</span><textarea name="item" rows="3"></textarea></label>')],
};

export default {
  id: 'form-field-scope',
  about: 'Which controls count as fields and what counts as their name: a honeypot, a field tied to its form by an attribute, a row in a template, hints, icons and placeholders.',
  source: [
    'docs/CHECKS-SPEC.md: cro.form.control_unnamed, cro.form.placeholder_only',
    'https://www.w3.org/WAI/WCAG22/Techniques/failures/F68',
    'https://www.w3.org/TR/html-aam-1.0/',
    'https://html.spec.whatwg.org/multipage/scripting.html#the-template-element',
    'https://web.dev/articles/sign-in-form-best-practices',
  ],
  routes: {
    '/': page({ title: 'Harbour office', path: '/', body: `<ul>${Object.entries(pages).map(([path, [title]]) => `<li><a href="${path}">${title}</a></li>`).join('')}</ul>` }),
    ...Object.fromEntries(Object.entries(pages).map(([path, [title, body]]) => [path, page({ title, path, body })])),
  },
  expect: [
    { check: 'cro.form.control_unnamed', path: '/contact', result: 'quiet', why: 'The field without a name is a trap for robots in an off-screen, aria-hidden box; hidden controls are not judged.' },
    { check: 'cro.form.control_unnamed', path: '/booking', result: 'fail', why: 'The textarea belongs to the form that its form attribute names, although it stands outside it, and the heading above it is no label.' },
    { check: 'cro.form.control_unnamed', path: '/boat-list', result: 'quiet', why: 'The content of a template element is inert: it is no part of the page until a script copies it.' },
    { check: 'cro.form.placeholder_only', path: '/ask', result: 'fail', why: 'for="mail" names no element (the field\'s id is e-mail), so the placeholder is the field\'s only name.' },
    { check: 'cro.form.control_unnamed', path: '/ask', result: 'quiet', why: 'A placeholder still gives an accessible name; the placeholder check reports the field.' },
    { check: 'cro.form.placeholder_only', path: '/find', result: 'quiet', why: 'The title attribute names the field before the placeholder does.' },
    { check: 'cro.form.control_unnamed', path: '/tide-alert', result: 'fail', why: 'aria-describedby gives a description and no name.' },
    { check: 'cro.form.control_unnamed', path: '/lost-property', result: 'fail', why: 'The label holds only an icon that aria-hidden takes out of the accessibility tree, so it gives no name.' },
  ],
};
