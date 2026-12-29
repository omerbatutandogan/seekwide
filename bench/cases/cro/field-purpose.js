import { page } from '../page.js';

const form = (body, send = 'Send') => `<form action="/send" method="post">${body}<button type="submit">${send}</button></form>`;

const pages = {
  '/berth': ['Ask for a berth', form('<p><label for="which">Name of the boat</label> <input type="text" id="which" name="boat_name"></p><p><label for="length">Length in metres</label> <input type="number" id="length" name="length"></p>')],
  '/phone-repair': ['Phone repair on the quay', form('<p><label for="model">Which phone fell into the water?</label> <input type="text" id="model" name="phone_model"></p>')],
  '/letter-settings': ['Settings of the newsletter', form('<p><label for="often">How often shall we write?</label> <select id="often" name="email_frequency"><option>Every week</option><option>Every month</option></select></p>')],
  '/small-ads': ['Place a small ad', form('<p><label for="line">Heading of the ad</label> <input type="text" id="line" name="ad_title"></p><p><label for="words">Text</label> <textarea id="words" name="ad_text"></textarea></p>')],
  '/crew': ['Join the crew', form('<p><label for="f1">First name</label> <input type="text" id="f1" name="applicant[first_name]"></p>')],
};

/** A whole page in the language it names. */
const local = ({ lang, path, title, description, text, body }) => ({
  body: `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
<link rel="canonical" href="{origin}${path}">
</head>
<body><main><h1>${title}</h1><p>${text}</p>${body}</main></body>
</html>`,
});

export default {
  id: 'field-purpose',
  about: 'Fields whose names hold a personal word but ask for something else (a boat, a phone model, an advertisement), next to fields that ask for the visitor\'s own details in three languages.',
  source: [
    'docs/CHECKS-SPEC.md: cro.form.autocomplete_missing, cro.form.input_type_generic, "Personal field"',
    'https://www.w3.org/WAI/WCAG22/Understanding/identify-input-purpose.html',
    'https://web.dev/articles/payment-and-address-form-best-practices',
  ],
  routes: {
    '/': page({
      title: 'Harbour office',
      path: '/',
      body: `<ul>${Object.entries(pages).map(([path, [title]]) => `<li><a href="${path}">${title}</a></li>`).join('')}<li><a href="/de/anfrage" hreflang="de" lang="de">Prospekt anfordern</a></li><li><a href="/tr/kayit" hreflang="tr" lang="tr">Tura kayıt</a></li></ul>`,
    }),
    ...Object.fromEntries(Object.entries(pages).map(([path, [title, body]]) => [path, page({ title, path, body })])),
    '/de/anfrage': local({
      lang: 'de',
      path: '/de/anfrage',
      title: 'Prospekt anfordern',
      description: 'Wir schicken den Prospekt der Hafenrundfahrt kostenlos nach Hause.',
      text: 'Der Prospekt zeigt alle Rundfahrten der Saison mit Abfahrten und Preisen. Wir legen die nächste Verkaufsstelle in Ihrer Nähe bei, dafür brauchen wir nur eine Angabe.',
      body: form('<p><label for="f1">Postleitzahl</label> <input type="text" id="f1" name="plz" inputmode="numeric"></p>', 'Anfordern'),
    }),
    '/tr/kayit': local({
      lang: 'tr',
      path: '/tr/kayit',
      title: 'Tura kayıt',
      description: 'Liman turuna kayıt olmak için adınızı yazmanız yeterli.',
      text: 'Tekne her gün saat onda eski vincin önünden kalkar ve bir saat sonra balık pazarında durur. Yerinizi ayırmamız için kim olduğunuzu yazın, ücreti teknede ödersiniz.',
      body: form('<p><label for="f1">Adınız ve soyadınız</label> <input type="text" id="f1" name="ad_soyad"></p>', 'Gönder'),
    }),
  },
  expect: [
    { check: 'cro.form.autocomplete_missing', path: '/phone-repair', result: 'quiet', why: 'phone_model asks for a device and not for a phone number; no input purpose of WCAG 1.3.5 fits it.' },
    { check: 'cro.form.input_type_generic', path: '/phone-repair', result: 'quiet', why: 'web.dev asks for type="tel" for phone numbers, and a model name is none.' },
    { check: 'cro.form.autocomplete_missing', path: '/letter-settings', result: 'quiet', why: 'email_frequency is a choice between weekly and monthly, not the visitor\'s address.' },
    { check: 'cro.form.autocomplete_missing', path: '/small-ads', result: 'quiet', why: 'On an English form "ad" is an advertisement, not the Turkish word for a name.' },
    { check: 'cro.form.autocomplete_missing', path: '/crew', result: 'fail', why: 'applicant[first_name] asks for the visitor\'s first name and has no autocomplete value.' },
    { check: 'cro.form.autocomplete_missing', path: '/de/anfrage', result: 'fail', why: 'plz is the German short form of postal code, and the field has no autocomplete value.' },
    { check: 'cro.form.autocomplete_missing', path: '/tr/kayit', result: 'fail', why: 'ad_soyad is Turkish for first and last name, and the field has no autocomplete value.' },
  ],
};
