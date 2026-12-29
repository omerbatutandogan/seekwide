import { page } from '../page.js';

const text = (names, attributes = '') => names.map((name) => `<p><label for="${name}">${name.replace(/-/g, ' ')}</label> <input type="text" id="${name}" name="${name}"${attributes}></p>`).join('');
const radios = (name, question, options) => `<fieldset><legend>${question}</legend>${options.map((option) => `<label><input type="radio" name="${name}" value="${option}"> ${option}</label>`).join('')}</fieldset>`;
const send = '<button type="submit">Send</button>';

const pages = {
  '/membership': ['Membership', `<form id="membership" action="/send" method="post"><input type="hidden" name="season" value="2027"><input type="hidden" name="source" value="site"><input type="hidden" name="token" value="4c1f">
${text(['boat', 'length', 'colour', 'engine', 'sails', 'berth', 'insurance', 'wishes'])}<div hidden><label for="website">Leave this empty</label><input type="text" id="website" name="website"></div><input type="reset" value="Start again"><input type="submit" value="Send"></form>`],
  '/regatta-entry': ['Regatta entry', `<form id="regatta" action="/send" method="post">${text(['boat', 'class', 'sail-number', 'skipper-licence', 'crew-size', 'start-time', 'shirt-colour'])}${radios('meal', 'What do you eat?', ['fish', 'meat', 'cheese', 'vegan', 'nothing'])}${send}</form>`],
  '/charter': ['Charter', `<form id="charter" action="/send" method="post">${text(['boat', 'day', 'hour', 'guests', 'route', 'music', 'food'])}${send}</form><h2>For the skipper</h2>${text(['draught', 'moorings'], ' form="charter"')}`],
  '/crew-application': ['Crew application', `<form id="crew-application" action="/send" method="post">${text(['licence', 'languages', 'watch', 'knots', 'cooking', 'songs', 'boots'])}${radios('swims', 'Can you swim?', ['yes', 'no'])}${radios('climbs', 'Can you climb a mast?', ['yes', 'no'])}${send}</form>`],
  '/two-offices': ['Two offices', `<form id="north-office" action="/north" method="post">${text(['north-topic', 'north-boat', 'north-berth', 'north-day', 'north-text'])}${send}</form><form id="south-office" action="/south" method="post">${text(['south-topic', 'south-boat', 'south-berth', 'south-day', 'south-text'])}${send}</form>`],
  '/find-a-berth': ['Find a berth', `<search><form id="berth-filter" action="/berths">${text(['pier', 'width', 'depth', 'power', 'water', 'crane', 'shade', 'distance', 'price', 'nights'])}<button type="submit">Search</button></form></search>`],
  '/survey': ['Survey', `<form id="survey" action="/send" method="post"><fieldset><legend>The boat</legend>${text(['seats', 'noise', 'smell', 'speed'])}</fieldset><fieldset style="display:none"><legend>The crew</legend>${text(['skipper', 'stories', 'jokes', 'help'])}</fieldset><fieldset style="display:none"><legend>The quay</legend>${text(['signs', 'toilets', 'kiosk', 'parking'])}</fieldset><button type="button">Next</button></form>`],
};

export default {
  id: 'field-count',
  about: 'Forms around the limit of eight fields: hidden and submit inputs, radio groups, fields tied to a form from outside, two forms on a page, a search form and a form in steps.',
  source: [
    'docs/CHECKS-SPEC.md: cro.form.field_count_high',
    'https://html.spec.whatwg.org/multipage/input.html#radio-button-group',
    'https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#attr-fae-form',
  ],
  routes: {
    '/': page({ title: 'Marina', path: '/', body: `<ul>${Object.entries(pages).map(([path, [title]]) => `<li><a href="${path}">${title}</a></li>`).join('')}</ul>` }),
    ...Object.fromEntries(Object.entries(pages).map(([path, [title, body]]) => [path, page({ title, path, body })])),
  },
  expect: [
    { check: 'cro.form.field_count_high', path: '/membership', result: 'quiet', why: 'Eight fields can be seen; hidden inputs, a hidden trap for robots, a reset and a submit input are no visible fields.' },
    { check: 'cro.form.field_count_high', path: '/regatta-entry', result: 'quiet', why: 'Seven text fields and one group of five radio buttons, which counts once: eight.' },
    { check: 'cro.form.field_count_high', path: '/charter', match: 'charter', result: 'fail', why: 'Seven fields in the form and two outside it that its id names through their form attribute: nine.' },
    { check: 'cro.form.field_count_high', path: '/crew-application', match: 'crew-application', result: 'fail', why: 'Seven text fields and two groups of radio buttons with names of their own: nine.' },
    { check: 'cro.form.field_count_high', path: '/two-offices', result: 'quiet', why: 'The fields are counted per form, and each form has five.' },
    { check: 'cro.form.field_count_high', path: '/find-a-berth', result: 'quiet', why: 'A form in a search element is a search form, which is not judged.' },
    { check: 'cro.form.field_count_high', path: '/survey', result: 'quiet', why: 'Two of the three steps are hidden, so the visitor sees four fields.' },
  ],
};
