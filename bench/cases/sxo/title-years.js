import { page, prose } from '../page.js';

/** A page whose title and heading differ, in any language. */
const doc = ({ lang = 'en', dir = 'ltr', title, h1, path, body }) => ({
  headers: { 'content-type': 'text/html; charset=utf-8' },
  body: `<!doctype html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${title}">
<link rel="canonical" href="{origin}${path}">
</head>
<body>
<main>
<h1>${h1}</h1>
${body}
<p><a href="/">Nordkai marina</a></p>
</main>
</body>
</html>`,
});

export default {
  id: 'title-years',
  about: 'Titles that name an older year than the heading, with the year set in its own line or in Arabic digits, next to titles whose year is right.',
  source: [
    'docs/CHECKS-SPEC.md: sxo.title.year_stale',
    'https://developers.google.com/search/docs/appearance/title-link',
  ],
  routes: {
    '/': page({
      title: 'Nordkai marina',
      path: '/',
      body: `<ul>
<li><a href="/show">Boat show in September</a></li>
<li><a href="/ar/ferry">مواعيد العبّارة</a></li>
<li><a href="/de/gebuehren">Liegegebühren</a></li>
<li><a href="/de/winterlager">Winterlager in der Halle</a></li>
<li><a href="/es/alquiler">Alquiler de barcos</a></li>
<li><a href="/rules">Rules of the harbour</a></li>
</ul>`,
    }),
    '/show': doc({
      title: 'Boat show 2024 | Nordkai',
      h1: '<span style="display:block">Boat show</span><span style="display:block">2026</span>',
      path: '/show',
      body: prose('The boat show'),
    }),
    '/ar/ferry': doc({
      lang: 'ar',
      dir: 'rtl',
      title: 'مواعيد العبّارة ٢٠٢٤ | نوردكاي',
      h1: 'مواعيد العبّارة ٢٠٢٦',
      path: '/ar/ferry',
      body: `<p>تنطلق العبّارة كل مساء من الرصيف الشمالي في الساعة التاسعة وتصل إلى ميناء الجزيرة في السادسة صباحا. يبدأ استقبال الركاب قبل ساعة من الإبحار، لذلك ننصح من يسافر بسيارته أن يصل مبكرا.</p>
<p>قد تتوقف الرحلات في الشتاء عندما تشتد الرياح، وننشر الخبر هنا قبل ظهر اليوم نفسه ونتصل بكل من حجز تذكرة.</p>`,
    }),
    '/de/gebuehren': doc({
      lang: 'de',
      title: 'Liegegebühren 2024 – Hafen Nordkai, gegründet 1987',
      h1: 'Liegegebühren 2026',
      path: '/de/gebuehren',
      body: `<p>Die Gebühr richtet sich nach der Länge des Bootes und der Dauer des Aufenthalts. Gäste zahlen am Automaten neben dem Hafenbüro, Dauerlieger bekommen im Januar eine Rechnung.</p>
<p>Strom und Wasser sind im Preis enthalten. Wer länger als eine Woche bleibt, zahlt für die siebte Nacht nichts.</p>`,
    }),
    '/de/winterlager': doc({
      lang: 'de',
      title: 'Winterlager 2025/26 | Nordkai',
      h1: 'Winterlager von Oktober 2025 bis April 2026',
      path: '/de/winterlager',
      body: `<p>Ab Anfang Oktober kranen wir die Boote aus dem Wasser und stellen sie in die Halle. Im April kommen sie frisch gewaschen zurück an den Steg.</p>
<p>Die Plätze werden nach Länge vergeben. Wer im letzten Winter hier war, hat bis Ende August Vorrang.</p>`,
    }),
    '/es/alquiler': doc({
      lang: 'es',
      title: 'Alquiler de barcos desde 1998 | Nordkai',
      h1: 'Temporada 2026: barcos y horarios',
      path: '/es/alquiler',
      body: `<p>Los barcos salen del muelle norte a partir de las nueve de la mañana. Hay botes de remos para dos personas y veleros pequeños para quien ya sabe navegar.</p>
<p>El precio incluye los chalecos y una breve explicación en el agua. Si el viento pasa de cuarenta nudos, cambiamos la fecha sin coste.</p>`,
    }),
    '/rules': doc({
      title: 'Harbour rules 2026 | Nordkai',
      h1: 'Harbour rules, first printed in 2019',
      path: '/rules',
      body: prose('The set of harbour rules'),
    }),
  },
  expect: [
    { check: 'sxo.title.year_stale', path: '/show', result: 'fail', why: 'The heading says Boat show 2026, set in two lines, and the title still says 2024.' },
    { check: 'sxo.title.year_stale', path: '/ar/ferry', result: 'fail', why: 'The title names ٢٠٢٤ (2024) and the heading ٢٠٢٦ (2026): four digits each, written in Arabic numerals.' },
    { check: 'sxo.title.year_stale', path: '/de/gebuehren', result: 'fail', why: 'The founding year 1987 does not count; the year of the title is 2024 and the heading says 2026.' },
    { check: 'sxo.title.year_stale', path: '/de/winterlager', result: 'quiet', why: 'The title names the season 2025/26, the same winter as the heading, so it is up to date.' },
    { check: 'sxo.title.year_stale', path: '/es/alquiler', result: 'quiet', why: '"desde 1998" (since 1998) is a founding year, so the title names no year that could be out of date.' },
    { check: 'sxo.title.year_stale', path: '/rules', result: 'quiet', why: 'The year of the heading is older than the one in the title.' },
  ],
};
