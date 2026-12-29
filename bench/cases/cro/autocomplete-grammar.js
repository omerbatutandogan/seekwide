import { page } from '../page.js';

const field = (id, label, autocomplete, type = 'text') => `<p><label for="${id}">${label}</label> <input type="${type}" id="${id}" name="${id}" autocomplete="${autocomplete}"></p>`;
const form = (...fields) => `<form action="/send" method="post">${fields.join('')}<button type="submit">Send</button></form>`;

const pages = {
  '/gift-order': ['Order a gift', form(field('to-name', 'Name', 'section-gift shipping name'), field('to-street', 'Street', 'SECTION-gift Shipping Street-Address'), field('to-mobile', 'Mobile number', 'section-gift shipping mobile tel', 'tel'))],
  '/sign-in': ['Sign in', form(field('login', 'User name or email', 'username email'), field('secret', 'Password', 'current-password', 'password'))],
  '/passkey': ['Sign in with a passkey', form(field('login', 'User name', 'username webauthn'))],
  '/call-me': ['Call me', form(field('phone', 'Mobile number', 'tel mobile', 'tel'))],
  '/card': ['Pay by card', form(field('card-number', 'Card number', 'cc-number'), field('check-digits', 'Three digits on the back', 'cc-cvc'))],
  '/moving': ['Moving house', form(field('street', 'New street', 'home street-address'))],
  '/confirm': ['Confirm', form(field('code', 'Code from the message', 'one-time-code'), field('born', 'Date of birth', 'bday', 'date'))],
  '/guest-book': ['Guest book', form(field('nick', 'Name in the book', 'nickname'), '<div style="display:none"><label for="site">Leave this empty</label><input type="text" id="site" name="site" autocomplete="nope"></div>')],
};

export default {
  id: 'autocomplete-grammar',
  about: 'autocomplete values with sections, address and contact prefixes in and out of order, two purposes in one value, and tokens that only look right.',
  source: [
    'docs/CHECKS-SPEC.md: cro.form.autocomplete_invalid',
    'https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#autofill',
  ],
  routes: {
    '/': page({ title: 'Harbour shop', path: '/', body: `<ul>${Object.entries(pages).map(([path, [title]]) => `<li><a href="${path}">${title}</a></li>`).join('')}</ul>` }),
    ...Object.fromEntries(Object.entries(pages).map(([path, [title, body]]) => [path, page({ title, path, body })])),
  },
  expect: [
    { check: 'cro.form.autocomplete_invalid', path: '/gift-order', result: 'quiet', why: 'A section, then shipping, then mobile and a contact field is the order the standard gives, in any letter case.' },
    { check: 'cro.form.autocomplete_invalid', path: '/sign-in', result: 'fail', why: 'The grammar allows one field name; "username email" has two.' },
    { check: 'cro.form.autocomplete_invalid', path: '/passkey', result: 'quiet', why: 'webauthn may follow the field name.' },
    { check: 'cro.form.autocomplete_invalid', path: '/call-me', result: 'fail', why: 'mobile stands before the contact field, not after it: "mobile tel" is valid, "tel mobile" is not.' },
    { check: 'cro.form.autocomplete_invalid', path: '/card', result: 'fail', why: 'The standard\'s name for the security code is cc-csc; cc-cvc is no field name.' },
    { check: 'cro.form.autocomplete_invalid', path: '/moving', result: 'fail', why: 'home, work and mobile go before a phone, email or impp field only, not before an address.' },
    { check: 'cro.form.autocomplete_invalid', path: '/confirm', result: 'quiet', why: 'one-time-code and bday are field names of the standard.' },
    { check: 'cro.form.autocomplete_invalid', path: '/guest-book', result: 'quiet', why: 'The value "nope" stands on a hidden trap for robots; only visible fields are judged.' },
  ],
};
