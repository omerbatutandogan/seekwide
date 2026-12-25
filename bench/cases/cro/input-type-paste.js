import { page } from '../page.js';

const form = (body) => `<form action="/send" method="post">${body}<button type="submit">Send</button></form>`;

const pages = {
  '/call-back': ['Call me back', form('<label for="phone">Phone number</label> <input type="phone" id="phone" name="phone" autocomplete="tel">')],
  '/invoice': ['Invoice by mail', form('<label for="recipient">Where shall the invoice go?</label> <input id="recipient" name="recipient" autocomplete="work email">')],
  '/log-in': ['Log in', form('<label for="who">Email address or phone number</label> <input type="text" id="who" name="email_or_phone" autocomplete="username">')],
  '/register': ['Register', form('<label for="email">Email address</label> <input type="email" id="email" name="email" autocomplete="email"><label for="again">The same address again</label> <input type="email" id="again" name="email_again" autocomplete="email" onpaste="return false;">')],
  '/new-password': ['New password', form('<label for="pass">New password</label> <input type="password" id="pass" name="new_pass" autocomplete="new-password" onpaste="showHint(this); event.preventDefault()">')],
  '/change-address': ['Change your address', form('<label for="email">New email address</label> <input type="email" id="email" name="email" autocomplete="email" oncopy="return false" oncut="return false" onpaste="countPastes(this)">')],
};

export default {
  id: 'input-type-paste',
  about: 'Phone and email fields with a made-up type or none, a field for either of two, and handlers that block pasting or something else.',
  source: [
    'docs/CHECKS-SPEC.md: cro.form.input_type_generic, cro.form.paste_blocked',
    'https://web.dev/articles/payment-and-address-form-best-practices',
    'https://html.spec.whatwg.org/multipage/input.html#attr-input-type',
    'https://developer.chrome.com/docs/lighthouse/best-practices/paste-preventing-inputs',
  ],
  routes: {
    '/': page({ title: 'Harbour office', path: '/', body: `<ul>${Object.entries(pages).map(([path, [title]]) => `<li><a href="${path}">${title}</a></li>`).join('')}</ul>` }),
    ...Object.fromEntries(Object.entries(pages).map(([path, [title, body]]) => [path, page({ title, path, body })])),
  },
  expect: [
    { check: 'cro.form.input_type_generic', path: '/call-back', result: 'fail', why: 'HTML has no type "phone"; an unknown type is a plain text field, so phones show no number pad.' },
    { check: 'cro.form.input_type_generic', path: '/invoice', result: 'fail', why: 'The autocomplete value has the token email, and an input without a type is a text field.' },
    { check: 'cro.form.input_type_generic', path: '/log-in', result: 'quiet', why: 'The name says "email or phone": neither type fits both.' },
    { check: 'cro.form.paste_blocked', path: '/register', result: 'fail', why: 'The onpaste handler of the second email field returns false, which blocks pasting.' },
    { check: 'cro.form.paste_blocked', path: '/new-password', result: 'fail', why: 'The handler calls preventDefault after a call of its own, which blocks pasting into the password field.' },
    { check: 'cro.form.paste_blocked', path: '/change-address', result: 'quiet', why: 'Only copying and cutting return false; the onpaste handler blocks nothing.' },
  ],
};
