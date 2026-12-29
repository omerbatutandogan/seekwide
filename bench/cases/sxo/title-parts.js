import { page, prose } from '../page.js';

/** A page whose title and heading differ, in any language. */
const doc = ({ lang = 'en', title, h1, path, body }) => ({
  headers: { 'content-type': 'text/html; charset=utf-8' },
  body: `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${h1}">
<link rel="canonical" href="{origin}${path}">
</head>
<body>
<main>
<h1>${h1}</h1>
${body}
<p><a href="/">Nordkai boat hire</a></p>
</main>
</body>
</html>`,
});

export default {
  id: 'title-parts',
  about: 'Titles with a missing part, one of them with the full-width bar of Japanese sites, next to titles where a minus sign or a slash belongs to a number.',
  source: [
    'docs/CHECKS-SPEC.md: sxo.title.half_empty',
    'https://developers.google.com/search/docs/appearance/title-link',
    'https://www.unicode.org/charts/PDF/UFF00.pdf',
  ],
  routes: {
    '/': page({
      title: 'Nordkai boat hire',
      path: '/',
      body: `<ul>
<li><a href="/ja/fares">料金案内</a></li>
<li><a href="/moorings">Moorings by the month</a></li>
<li><a href="/hire">Hire a boat for a day</a></li>
<li><a href="/de/sale">Sommer-Sale bei den Kajaks</a></li>
<li><a href="/de/abschleppen">Hilfe auf dem Wasser</a></li>
<li><a href="/winter">Winter storage offer</a></li>
</ul>`,
    }),
    '/ja/fares': doc({
      lang: 'ja',
      title: '料金案内｜',
      h1: '料金案内',
      path: '/ja/fares',
      body: `<p>貸しボートの料金は時間と艇の大きさで決まります。二人乗りの手漕ぎボートは一時間千二百円、帆のついた小さな艇は半日で八千円です。</p>
<p>救命胴衣と簡単な練習は料金に含まれています。雨の日や風の強い日の中止は無料で、別の日に変えることもできます。</p>`,
    }),
    '/moorings': doc({
      title: 'Moorings by the month &#8211; ',
      h1: 'Moorings by the month',
      path: '/moorings',
      body: prose('A mooring by the month'),
    }),
    '/hire': doc({
      title: 'Hire a boat for a day | | Nordkai',
      h1: 'Hire a boat for a day',
      path: '/hire',
      body: prose('Boat hire by the day'),
    }),
    '/de/sale': doc({
      lang: 'de',
      title: 'Sommer-Sale: -30 % auf alle Kajaks',
      h1: 'Sommer-Sale bei den Kajaks',
      path: '/de/sale',
      body: `<p>Bis Ende August kosten alle Kajaks aus dem Verleih dreißig Prozent weniger. Die Boote sind zwei Jahre alt, geprüft und sofort zum Mitnehmen.</p>
<p>Wer mag, fährt vorher eine Runde im Hafenbecken. Paddel und Spritzdecke gibt es zum halben Preis dazu, solange der Vorrat reicht.</p>`,
    }),
    '/de/abschleppen': doc({
      lang: 'de',
      title: '24/7 Abschleppdienst | Nordkai',
      h1: 'Hilfe auf dem Wasser, Tag und Nacht',
      path: '/de/abschleppen',
      body: `<p>Wenn der Motor aufgibt, kommt unser Schlepper innerhalb einer Stunde, auch nachts und an Feiertagen. Ein Anruf genügt.</p>
<p>Halten Sie die Position bereit und ziehen Sie die Westen an. Die Fahrt bis zum Kran kostet einen festen Preis, den wir am Telefon nennen.</p>`,
    }),
    '/winter': doc({
      title: '-20 % on winter storage until March',
      h1: 'Winter storage costs less until March',
      path: '/winter',
      body: prose('Winter storage'),
    }),
  },
  expect: [
    { check: 'sxo.title.half_empty', path: '/ja/fares', result: 'fail', why: 'The part after the bar is missing, as in Google\'s "| Site Name" example; ｜ is the full-width form of the same bar.' },
    { check: 'sxo.title.half_empty', path: '/moorings', result: 'fail', why: 'The title ends with a dash and nothing after it: the site name is missing.' },
    { check: 'sxo.title.half_empty', path: '/hire', result: 'fail', why: 'Between the two bars there is only a space, so a part is missing.' },
    { check: 'sxo.title.half_empty', path: '/de/sale', result: 'quiet', why: 'The sign before 30 % is a minus and no separator; no part of the title is missing.' },
    { check: 'sxo.title.half_empty', path: '/de/abschleppen', result: 'quiet', why: 'The slash in 24/7 has no space beside it and belongs to the word; both parts around the bar have text.' },
    { check: 'sxo.title.half_empty', path: '/winter', result: 'quiet', why: 'The minus at the start has a figure right behind it and no space, so the title starts with a word.' },
  ],
};
