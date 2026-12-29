import { page } from '../page.js';

const form = (body) => `<form action="/send" method="post">${body}<button type="submit">Send</button></form>`;

const pages = {
  '/tour-length': ['Length of the tour', form('<label>Hours on the water <output>2</output> <input type="range" name="hours" min="1" max="6" value="2"></label>')],
  '/house-rules': ['House rules', form('<label><input type="hidden" name="agree" value="0"><input type="checkbox" name="agree" value="1"> I have read the rules of the quay</label>')],
  '/newsletter': ['Newsletter', `${form('<label for="email">Email for the weekly letter</label><input type="email" id="email" name="email" autocomplete="email">')}
<h2>Storm warnings</h2>
${form('<label for="email">Email for storm warnings</label><input type="email" id="email" name="email" autocomplete="email">')}`],
  '/noise-report': ['Report noise', form('<label><select name="source"><option>Crane</option><option>Ferry</option><option>Something else</option></select></label>')],
  '/arrival': ['Arrival', form('<fieldset><legend>Day of arrival</legend><input type="date" name="arrival"></fieldset>')],
  '/boat-repair': ['Boat repair', form('<label for="boat-type">Type of boat</label><input type="text" id="Boat-Type" name="boat_type">')],
  '/wind': ['How much wind is too much', `<p id="ask-wind" hidden>Strongest wind you would sail in, in knots</p>${form('<input type="number" name="wind" aria-labelledby="ask-unit ask-wind">')}`],
  '/call-back': ['Call me back', form('<p><input type="tel" id="cb-phone" name="phone" autocomplete="tel" placeholder=" "><label for="cb-phone">Phone number</label></p>')],
};

export default {
  id: 'label-association',
  about: 'Labels that stand next to a field without naming it (an output first, a repeated id, a legend, another letter case) and names that are easy to overlook.',
  source: [
    'docs/CHECKS-SPEC.md: cro.form.control_unnamed, "Name source"',
    'https://html.spec.whatwg.org/multipage/forms.html#labeled-control',
    'https://www.w3.org/WAI/WCAG22/Techniques/failures/F68',
    'https://www.w3.org/TR/accname-1.2/',
  ],
  routes: {
    '/': page({ title: 'Harbour office', path: '/', body: `<ul>${Object.entries(pages).map(([path, [title]]) => `<li><a href="${path}">${title}</a></li>`).join('')}</ul>` }),
    ...Object.fromEntries(Object.entries(pages).map(([path, [title, body]]) => [path, page({ title, path, body })])),
  },
  expect: [
    { check: 'cro.form.control_unnamed', path: '/tour-length', result: 'fail', why: 'A label without for labels its first labelable descendant, here the output element, so the range input has no name.' },
    { check: 'cro.form.control_unnamed', path: '/house-rules', result: 'quiet', why: 'A hidden input is not labelable, so the checkbox after it is the labeled control of the label around both.' },
    { check: 'cro.form.control_unnamed', path: '/newsletter', result: 'fail', why: 'Both labels name the first element with the id email; the second field repeats the id and has no name.' },
    { check: 'cro.form.control_unnamed', path: '/noise-report', result: 'fail', why: 'The label holds no text but that of the options, which does not count as the label\'s text.' },
    { check: 'cro.form.control_unnamed', path: '/arrival', result: 'fail', why: 'A legend names the group of fields and not the field in it.' },
    { check: 'cro.form.control_unnamed', path: '/boat-repair', result: 'fail', why: 'Ids are case-sensitive: for="boat-type" does not match id="Boat-Type".' },
    { check: 'cro.form.control_unnamed', path: '/wind', result: 'quiet', why: 'aria-labelledby skips the id that does not exist and takes the text of the other element, which may be hidden when it is named directly.' },
    { check: 'cro.form.control_unnamed', path: '/call-back', result: 'quiet', why: 'The label may follow its field; for matches the id exactly.' },
  ],
};
