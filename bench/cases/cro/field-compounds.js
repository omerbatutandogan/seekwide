import { page } from '../page.js';

const form = (field, send = 'Send') => `<form action="/send" method="post"><p>${field}</p><button type="submit">${send}</button></form>`;
const text = (name, label) => `<label for="field">${label}</label> <input type="text" id="field" name="${name}">`;

/** Path, language, title, description, a sentence of its own and the form. */
const pages = [
  ['/call-back', 'en', 'We call you back', 'Leave a number and the harbour office rings you the same afternoon.', 'We ring between two and five, after the last ferry has left and the office is quiet.', form(text('customer_phone', 'Phone number'))],
  ['/news', 'en', 'News from the quay', 'A short letter on Fridays with tides, prices and what the boats brought in.', 'The letter leaves on Friday at noon and has never been longer than one page.', form(text('e-mail', 'E-mail: we never pass on your address or phone number'))],
  ['/dial', 'en', 'Which country do you ring from?', 'Tell us the country so that the pilot can reach you on the water.', 'Pilots ring abroad every day, and a wrong country is why most calls fail.', form('<label for="field">Country code</label> <select id="field" name="phone_country_code"><option>+31</option><option>+47</option></select>')],
  ['/trade-in', 'en', 'Swap your wet phone', 'The shop on the quay takes phones that went overboard and says what they are worth.', 'Dry it for a day before you bring it, and do not try to switch it on.', form(text('phone', 'Model of your phone'))],
  ['/log-in', 'en', 'Your berth online', 'Berth holders see their bills and the date of the next inspection here.', 'The customer number is on every bill, at the top right beside the anchor.', form(text('email', 'Email address or customer number'), 'Continue')],
  ['/code', 'en', 'One more step', 'Type the six digits that we sent, and the booking is yours.', 'The digits come within a minute; after ten minutes you need new ones.', form(text('phone_code', 'Verification code'), 'Check')],
  ['/parcel', 'en', 'A parcel for the boat', 'Say where the parcel should go, and the driver rings from the gate.', 'The gate opens at seven, and a parcel that comes earlier waits in the shed.', form(text('shipping_address[mobile]', 'Mobile number'))],
  ['/pilot', 'en', 'Ask for a pilot', 'The pilot rings before you come in and tells you which side is free.', 'Come in on the flood if you can, because the ebb runs hard across the entrance.', form('<label>Phone <input type="text" name="phone"> Type digits only</label>')],
  ['/reach', 'en', 'Lost property', 'Tell us what you left on the ferry, and we ring when it turns up.', 'Most things turn up within a week, usually under a seat on the upper deck.', form(text('phone', 'What phone can we reach you on?'))],
  ['/abroad', 'en', 'Moorings from abroad', 'Ask for a mooring from another country, and we answer by phone.', 'We ring in the evening, when the lines are cheap and the office is quiet.', form(text('phone', 'Contact no. (include country code)'))],
  ['/offers', 'en', 'Last places on board', 'We write when a cabin is free at the last moment, never more than twice a month.', 'The last places go quickly, so read the letter on the day it comes.', form(text('email', 'Email, no spam or ads'))],
  ['/crew', 'en', 'Crew list', 'Give us the address that you use on duty, and the roster comes every Monday.', 'The roster covers two weeks and changes only when somebody is ill.', form('<label for="field">Email address <span>Type your work email</span></label> <input type="text" id="field" name="email">')],
  ['/confirm', 'en', 'Confirm your berth', 'We hold the berth for you as soon as you type back the code that we send.', 'The code comes within a minute, and the berth stays free for ten.', form(text('phone', 'Where should the code be sent?'), 'Send the code')],
  ['/ask', 'en', 'Ask the harbour master', 'Say what you need to know, and the harbour master answers before the evening.', 'Most questions are about the depth at the inner quay, which is three metres.', form(text('email', 'Contact (email or phone)'))],
  ['/workshop', 'en', 'The repair bench', 'We open phones that fell into the harbour and tell you what can be saved.', 'Salt does more harm than water, so bring it the same day if you can.', form(text('phone', 'Which phone can we repair for you?'))],
  ['/covers', 'en', 'Dry covers', 'A cover that keeps the spray out, cut for the phone that you carry.', 'We cut each cover while you wait, and it takes about ten minutes.', form(text('phone', 'Which phone do you have?'))],
  ['/de/rueckruf', 'de', 'Wir rufen zurück', 'Das Hafenamt ruft am selben Nachmittag zurück, wenn Sie eine Nummer hinterlassen.', 'Wir rufen zwischen zwei und fünf an, wenn die letzte Fähre weg ist.', form(text('telefon_privat', 'Telefon (tagsüber)'), 'Senden')],
  ['/de/ankauf', 'de', 'Ankauf nasser Handys', 'Der Laden am Kai nimmt Handys, die über Bord gingen, und nennt den Preis.', 'Lassen Sie das Gerät einen Tag trocknen und schalten Sie es nicht ein.', form(text('handy', 'Modell Ihres Handys'), 'Senden')],
  ['/de/nachricht', 'de', 'Nachricht an das Hafenamt', 'Schreiben Sie uns, was am Steg fehlt oder kaputt ist.', 'Wir lesen jede Nachricht am nächsten Morgen und schicken jemanden vorbei.', form('<label for="field">Nachricht</label> <textarea id="field" name="email_nachricht"></textarea>', 'Senden')],
  ['/tr/arayalim', 'tr', 'Sizi arayalım', 'Numaranızı bırakın, liman ofisi aynı gün öğleden sonra arasın.', 'Son vapur kalktıktan sonra, saat ikiyle beş arasında arıyoruz.', form(text('cep_telefonu', 'Cep telefonunuz'), 'Gönder')],
  ['/tr/iletisim', 'tr', 'Size ulaşalım', 'Kayıp eşyanız bulununca haber verelim, bunun için bir telefon yazın.', 'Eşyaların çoğu bir hafta içinde üst güvertede bir koltuğun altından çıkar.', form(text('telefon', 'Hangi telefondan size ulaşabiliriz?'), 'Gönder')],
  ['/tr/bulten', 'tr', 'Bülten ayarları', 'Limandan haberleri ne kadar sık okumak istediğinizi seçin.', 'Bülten cuma günleri öğlen yola çıkar ve bir sayfayı hiç geçmez.', form('<label for="field">E-posta sıklığı</label> <select id="field" name="eposta_sikligi"><option>Her hafta</option><option>Her ay</option></select>', 'Kaydet')],
  ['/tr/kod', 'tr', 'Telefonunuzu doğrulayın', 'Rezervasyondan önce size altı haneli bir kod gönderiyoruz.', 'Kod bir dakika içinde gelir ve on dakika boyunca geçerlidir.', form(text('telefon', 'Doğrulama kodu gönderilecek numara'), 'Kodu gönder')],
  ['/es/amarre', 'es', 'Contrato de amarre', 'Pida un amarre para el año entero y le enviamos el contrato en tres días.', 'El contrato empieza el primer día del mes y se renueva cada primavera.', form(text('contrato[telefono]', 'Teléfono'), 'Enviar')],
  ['/es/taller', 'es', 'Taller del muelle', 'El taller seca y repara los aparatos que cayeron al agua en el puerto.', 'Déjelo secar un día entero antes de traerlo y no intente encenderlo.', form(text('modelo_telefono', 'Modelo del teléfono'), 'Enviar')],
  ['/fr/bulletin', 'fr', 'La lettre du port', 'Une courte lettre le vendredi avec les marées, les prix et la pêche du jour.', 'La lettre part le vendredi à midi et tient toujours sur une seule page.', form(text('courriel', 'Votre courriel'), 'Envoyer')],
  ['/pt/entrar', 'pt', 'A sua conta no porto', 'Veja as suas contas e a data da próxima inspeção do barco.', 'A conta fica aberta durante uma hora e depois fecha sozinha.', form(text('email', 'E-mail ou CPF'), 'Entrar')],
  ['/pt/conta', 'pt', 'Crie a sua conta', 'Com uma conta, veja as contas do barco e marque a próxima inspeção.', 'A conta é grátis e pode ser apagada em qualquer dia do ano.', form(text('email', 'E-mail que será o seu login'), 'Criar')],
  ['/pt/ligamos', 'pt', 'Nós ligamos para você', 'Deixe um número, e o escritório do porto liga na mesma tarde.', 'Ligamos entre as duas e as cinco, depois da saída do último barco.', form(text('telefone_ddd', 'Telefone (com DDD)'), 'Enviar')],
  ['/nl/code', 'nl', 'Nog een stap', 'Typ de zes cijfers die wij hebben gestuurd, en de ligplaats is van u.', 'De cijfers komen binnen een minuut en werken tien minuten lang.', form(text('telefoon_code', 'Code uit de sms'), 'Controleren')],
  ['/nl/bel-mij', 'nl', 'Bel mij terug', 'Laat een nummer achter en het havenkantoor belt dezelfde middag terug.', 'Wij bellen tussen twee en vijf, als de laatste boot vertrokken is.', form(text('telefoonnummer', 'Telefoonnummer'), 'Versturen')],
];

/** A whole page in its language. */
const local = ([path, lang, title, description, sentence, body]) => ({
  body: `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
<link rel="canonical" href="{origin}${path}">
</head>
<body><main><h1>${title}</h1><p>${description}</p><p>${sentence}</p>${body}</main></body>
</html>`,
});

const MISSING = 'cro.form.autocomplete_missing';
const GENERIC = 'cro.form.input_type_generic';
/** Both checks say the same of a page. */
const both = (path, result, purpose, type) => [{ check: MISSING, path, result, why: purpose }, { check: GENERIC, path, result, why: type }];

export default {
  id: 'field-compounds',
  about: 'In seven languages, fields that ask for the visitor\'s phone number or email address, next to fields named or labelled with the same words that ask for a device, a message, how often to write, a code or either of two things.',
  source: [
    'docs/CHECKS-SPEC.md: cro.form.autocomplete_missing, cro.form.input_type_generic, "Personal field"',
    'https://www.w3.org/WAI/WCAG22/Understanding/identify-input-purpose.html',
    'https://www.w3.org/WAI/WCAG22/Techniques/html/H98',
    'https://www.w3.org/TR/WCAG22/#input-purposes',
    'https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#autofill',
    'https://web.dev/articles/payment-and-address-form-best-practices',
  ],
  maxPages: 40,
  routes: {
    '/': page({ title: 'Harbour office', path: '/', body: `<ul>${pages.map(([path, lang, title]) => `<li><a href="${path}" hreflang="${lang}" lang="${lang}">${title}</a></li>`).join('')}</ul>` }),
    ...Object.fromEntries(pages.map((entry) => [entry[0], local(entry)])),
  },
  expect: [
    ...both('/call-back', 'fail', 'customer_phone, labelled "Phone number", asks for the visitor\'s number and names no purpose.', 'web.dev asks for type="tel" for phone numbers, and this one is type="text".'),
    ...both('/news', 'fail', 'The label asks for an e-mail; the address and the phone number come after its colon and are not asked for.', 'web.dev asks for type="email" for email addresses, and this one is type="text".'),
    { check: MISSING, path: '/dial', result: 'fail', why: 'The list of WCAG 2.2, section 7, has the country code of a phone number (tel-country-code), and a select is an input field to WCAG 1.3.5.' },
    { check: GENERIC, path: '/dial', result: 'quiet', why: 'A select has no type, and HTML has tel-country-code in the group Text, which holds no type="tel".' },
    ...both('/trade-in', 'quiet', 'H98 compares the purpose with the one the label indicates: a model of a phone, which is none in the list.', 'The label asks for a model, which is no phone number.'),
    ...both('/log-in', 'quiet', 'WCAG 1.3.5 lets a field that accepts two purposes name one or none.', 'type="email" would refuse a customer number.'),
    ...both('/code', 'quiet', 'A code that was sent is no information about the visitor, and the list of WCAG 2.2, section 7, has none.', 'The label asks for a code, which is no phone number.'),
    ...both('/parcel', 'fail', 'The part of the name in brackets and the label ask for a mobile number; the address around it says which one.', 'web.dev asks for type="tel" for phone numbers, and this one is type="text".'),
    ...both('/pilot', 'fail', 'The label asks for a phone; what follows the field is a hint on how to type it, not a type of phone.', 'web.dev asks for type="tel" for phone numbers, and this one is type="text".'),
    ...both('/reach', 'fail', 'The label asks for a phone to call, unlike the one of /covers, which asks for a device.', 'web.dev asks for type="tel" for phone numbers, and this one is type="text".'),
    ...both('/abroad', 'fail', 'The label asks for the whole number with its country code, not for the code alone.', 'web.dev asks for type="tel" for phone numbers, and this one is type="text".'),
    ...both('/offers', 'fail', 'The label asks for an email; the "or" stands between two things that will not come.', 'web.dev asks for type="email" for email addresses, and this one is type="text".'),
    ...both('/crew', 'fail', 'The label asks for an email address; the words in the element beside it say what to type, not a type of email.', 'web.dev asks for type="email" for email addresses, and this one is type="text".'),
    ...both('/confirm', 'fail', 'The label asks where to send a code, so the field takes the number and not the code.', 'web.dev asks for type="tel" for phone numbers, and this one is type="text".'),
    ...both('/ask', 'quiet', 'WCAG 1.3.5 lets a field that accepts two purposes name one or none.', 'type="email" would refuse a phone number.'),
    ...both('/workshop', 'quiet', 'The label asks which device to repair, and the list of WCAG 2.2, section 7, has no device.', 'A device is no phone number.'),
    ...both('/covers', 'quiet', 'The label asks which device somebody carries, and the list of WCAG 2.2, section 7, has no device.', 'A device is no phone number.'),
    ...both('/de/rueckruf', 'fail', 'telefon_privat, labelled "Telefon (tagsüber)", asks for the visitor\'s number and names no purpose.', 'A German phone field is type="text".'),
    ...both('/de/ankauf', 'quiet', 'The label asks for the model of a mobile phone (Handy).', 'A model is no phone number.'),
    { check: MISSING, path: '/de/nachricht', result: 'quiet', why: 'email_nachricht, labelled "Nachricht", takes the text of a message, and nobody writes an email address on several lines.' },
    ...both('/tr/arayalim', 'fail', 'cep_telefonu is Turkish for mobile phone; the field names no purpose.', 'A Turkish phone field is type="text".'),
    ...both('/tr/iletisim', 'fail', 'The label asks for a phone to call; the "size" in it is Turkish for "to you", not the size of a phone.', 'A Turkish phone field is type="text".'),
    { check: MISSING, path: '/tr/bulten', result: 'quiet', why: 'eposta_sikligi offers how often to write, and nobody picks an email address from such a list.' },
    ...both('/tr/kod', 'fail', 'The label asks for the number that a code will be sent to, not for the code.', 'A Turkish phone field is type="text".'),
    ...both('/es/amarre', 'fail', 'contrato[telefono], labelled "Teléfono", is the phone number in a contract, unlike contrato_telefono.', 'A Spanish phone field is type="text".'),
    ...both('/es/taller', 'quiet', 'modelo_telefono asks for the model of a phone, with the word for it first.', 'A model is no phone number.'),
    ...both('/fr/bulletin', 'fail', 'courriel is French for email; the field names no purpose.', 'A French email field is type="text".'),
    ...both('/pt/entrar', 'quiet', 'The field takes an email or a tax number (CPF), and WCAG 1.3.5 lets a field that accepts two purposes name one or none.', 'type="email" would refuse a tax number.'),
    ...both('/pt/conta', 'fail', 'The label asks for the email that will be the login; the "o" in it is "the" and not "or".', 'A Portuguese email field is type="text".'),
    ...both('/pt/ligamos', 'fail', 'The label asks for the phone number with its area code (DDD), so the field takes the whole number.', 'A Brazilian phone field is type="text".'),
    ...both('/nl/code', 'quiet', 'The label asks for the code from a text message, which is no information about the visitor.', 'A code is no phone number.'),
    ...both('/nl/bel-mij', 'fail', 'telefoonnummer is Dutch for phone number; the field names no purpose.', 'A Dutch phone field is type="text".'),
  ],
};
